// Windows 설치판에서만 있는 기능. 웹판과 ZIP판에서는 desktop이 undefined다.
import { OPEN_ERRORS, openedFile, type OpenedFile } from './files.ts';

type Invoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;

declare global {
  interface Window {
    __TAURI__?: { core: { invoke: Invoke } };
  }
}

async function open(invoke: Invoke, command: string): Promise<OpenedFile | null> {
  try {
    const file = await invoke<{ id: number; name: string; text: string } | null>(command);
    return file && { ...openedFile(file.name, file.text), id: file.id };
  } catch (code) {
    throw new Error(OPEN_ERRORS[code as keyof typeof OPEN_ERRORS] ?? '파일을 열지 못했습니다.');
  }
}

function connect(invoke: Invoke) {
  let dirty = false;
  return {
    startupFile: () => open(invoke, 'startup_file'),
    openFile: () => open(invoke, 'open_file'),
    /** id가 있으면 그 파일에 덮어쓰고, 없으면 위치를 묻는다. 취소하면 null. */
    async save(name: string, content: string, id?: number): Promise<{ id: number; name: string } | null> {
      try {
        return await invoke('save_file', { id: id ?? null, name, content });
      } catch {
        throw new Error('저장하지 못했습니다. 읽기 전용이거나 다른 프로그램에서 쓰는 파일인지 확인하고, 다른 이름으로 저장해 보세요.');
      }
    },
    setDirty(value: boolean): void {
      if (value === dirty) return;
      dirty = value;
      void invoke('set_dirty', { value });
    },
    /** 저장하지 않은 내용이 있는 채로 창을 닫으려 할 때 부른다. */
    onClose: (listener: () => void) => window.addEventListener('markflow-close', listener),
    close: () => void invoke('close_window'),
  };
}

export const desktop = window.__TAURI__ && connect(window.__TAURI__.core.invoke);
