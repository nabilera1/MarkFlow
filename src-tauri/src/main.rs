// 릴리스 빌드에서 콘솔 창을 띄우지 않는다.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
};

use serde::Serialize;
use tauri::{
    webview::{NewWindowResponse, PageLoadEvent},
    AppHandle, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

const MAX_BYTES: u64 = 10 * 1024 * 1024;

/// 사용자가 직접 고른 파일의 목록. 화면 쪽에는 경로 대신 번호만 넘겨서,
/// 화면의 코드가 고르지 않은 파일을 읽거나 쓸 수 없게 한다.
#[derive(Default)]
struct Files(Mutex<Vec<PathBuf>>);

impl Files {
    fn add(&self, path: PathBuf) -> usize {
        let mut files = self.0.lock().unwrap();
        files.push(path);
        files.len() - 1
    }

    fn get(&self, id: usize) -> Option<PathBuf> {
        self.0.lock().unwrap().get(id).cloned()
    }
}

/// 저장하지 않은 내용이 있는지. 있을 때만 창을 닫기 전에 화면 쪽에 묻는다.
#[derive(Default)]
struct Dirty(AtomicBool);

#[derive(Serialize)]
struct OpenedFile {
    id: usize,
    name: String,
    text: String,
}

#[derive(Serialize)]
struct SavedFile {
    id: usize,
    name: String,
}

fn file_name(path: &Path) -> String {
    path.file_name().unwrap_or_default().to_string_lossy().into_owned()
}

/// 실패하면 src/files.ts의 OPEN_ERRORS 키를 돌려준다.
fn read(path: &Path) -> Result<String, &'static str> {
    let extension = path.extension().unwrap_or_default().to_string_lossy().to_lowercase();
    if !["md", "markdown", "txt"].contains(&extension.as_str()) {
        return Err("type");
    }
    if fs::metadata(path).map_err(|_| "read")?.len() > MAX_BYTES {
        return Err("size");
    }
    String::from_utf8(fs::read(path).map_err(|_| "read")?).map_err(|_| "encoding")
}

fn open(files: &Files, path: PathBuf) -> Result<Option<OpenedFile>, &'static str> {
    let text = read(&path)?;
    let name = file_name(&path);
    Ok(Some(OpenedFile { id: files.add(path), name, text }))
}

/// 파일을 두 번 눌러 실행했을 때 그 파일을 연다.
#[tauri::command(async)]
fn startup_file(files: State<Files>) -> Result<Option<OpenedFile>, &'static str> {
    match std::env::args_os().nth(1) {
        Some(path) => open(&files, path.into()),
        None => Ok(None),
    }
}

#[tauri::command(async)]
fn open_file(window: WebviewWindow, files: State<Files>) -> Result<Option<OpenedFile>, &'static str> {
    let picked = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("열기")
        .add_filter("Markdown 문서", &["md", "markdown", "txt"])
        .blocking_pick_file();
    match picked.and_then(|file| file.into_path().ok()) {
        Some(path) => open(&files, path),
        None => Ok(None),
    }
}

/// id가 있으면 그 파일에 덮어쓰고, 없으면 저장할 위치를 묻는다. 취소하면 None.
#[tauri::command(async)]
fn save_file(
    window: WebviewWindow,
    files: State<Files>,
    id: Option<usize>,
    name: String,
    content: String,
) -> Result<Option<SavedFile>, &'static str> {
    let known = id.and_then(|id| files.get(id).map(|path| (id, path)));
    let (id, path) = match known {
        Some((id, path)) => (Some(id), path),
        None => {
            let filter: (&str, &[&str]) = if name.ends_with(".html") {
                ("HTML 문서", &["html"])
            } else if name.to_lowercase().ends_with(".txt") {
                ("텍스트 문서", &["txt"])
            } else {
                ("Markdown 문서", &["md", "markdown"])
            };
            let picked = window
                .dialog()
                .file()
                .set_parent(&window)
                .set_title("다른 이름으로 저장")
                .set_file_name(name)
                .add_filter(filter.0, filter.1)
                .blocking_save_file();
            match picked.and_then(|file| file.into_path().ok()) {
                Some(path) => (None, path),
                None => return Ok(None),
            }
        }
    };
    fs::write(&path, content).map_err(|_| "write")?;
    let name = file_name(&path);
    Ok(Some(SavedFile { id: id.unwrap_or_else(|| files.add(path)), name }))
}

#[tauri::command]
fn set_dirty(dirty: State<Dirty>, value: bool) {
    dirty.0.store(value, Ordering::Relaxed);
}

#[tauri::command]
fn close_window(window: WebviewWindow) {
    let _ = window.destroy();
}

fn create_window(app: &AppHandle) -> tauri::Result<()> {
    let opener = app.clone();
    let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
        .title("MarkFlow")
        .inner_size(1100.0, 700.0)
        .min_inner_size(400.0, 400.0)
        .prevent_overflow()
        .center()
        // 흰 화면이 번쩍이지 않도록 문서를 그린 뒤에 보여 준다.
        .visible(false)
        .on_page_load(|window, payload| {
            if payload.event() == PageLoadEvent::Finished {
                let _ = window.show();
                let _ = window.set_focus();
            }
        })
        // 파일 놓기는 웹판과 같은 코드가 처리한다.
        .disable_drag_drop_handler()
        .on_document_title_changed(|window, title| {
            let _ = window.set_title(&title);
        })
        // 앱 화면 밖으로 이동하지 않는다. 링크는 기본 브라우저나 메일 앱에서 연다.
        .on_navigation(|url| url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost"))
        .on_new_window(move |url, _| {
            if matches!(url.scheme(), "http" | "https" | "mailto" | "tel") {
                let _ = opener.opener().open_url(url.as_str(), None::<&str>);
            }
            NewWindowResponse::Deny
        })
        .build()?;

    let handle = window.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            if handle.state::<Dirty>().0.load(Ordering::Relaxed) {
                api.prevent_close();
                let _ = handle.eval("window.dispatchEvent(new Event('markflow-close'))");
            }
        }
    });
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        // 링크는 on_new_window에서만 연다. 플러그인의 클릭 처리는 화면에 열기 권한을 줘야 해서 끈다.
        .plugin(tauri_plugin_opener::Builder::new().open_js_links_on_click(false).build())
        .manage(Files::default())
        .manage(Dirty::default())
        .invoke_handler(tauri::generate_handler![
            startup_file,
            open_file,
            save_file,
            set_dirty,
            close_window
        ])
        .setup(|app| Ok(create_window(app.handle())?))
        .run(tauri::generate_context!())
        .expect("MarkFlow를 시작하지 못했습니다.");
}
