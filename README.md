# MarkFlow

Markdown을 붙여넣거나 열어 바로 확인하고 PDF, HTML, Markdown으로 저장하는 한국어 문서 변환기입니다. 서버, 회원가입, 외부 API가 없으며 모든 처리는 사용자 기기에서 이루어집니다.

사용 방법은 [사용 설명서](docs/사용설명서.md)에 있습니다.

## 세 가지 판

하나의 소스에서 CSS와 JavaScript를 모두 담은 `index.html` 한 개를 만듭니다. 설치판은 이 화면을 [Tauri](https://tauri.app)로 감싼 프로그램입니다.

| 판 | 산출물 | 실행 |
| --- | --- | --- |
| Windows 설치판 | `src-tauri/target/release/bundle/nsis/MarkFlow_<버전>_x64-setup.exe` | 설치한 뒤 시작 메뉴에서 엽니다 |
| Windows ZIP판 | `release/MarkFlow-<버전>-windows.zip` | 압축을 풀고 `index.html`을 엽니다 |
| 웹 | `dist/` | GitHub Pages 프로젝트 주소에서 엽니다 |

## 개발

Node.js 22.18 이상이 필요합니다.

```sh
npm ci
npm run dev        # 개발 서버
npm run check      # 타입 검사, 단위 테스트, 빌드, 묶음 만들기, 브라우저 테스트
```

브라우저 테스트를 처음 실행하기 전에 `npx playwright install chromium`을 실행합니다. 설치된 Edge로 검사하려면 환경 변수 `PW_CHANNEL`을 `msedge`로 지정합니다.

| 위치 | 내용 |
| --- | --- |
| `src/markdown.ts` | Markdown 변환과 정제. 미리보기, 복사, 저장이 같은 결과를 씁니다 |
| `src/files.ts` | 파일 읽기, 원문 보존 저장, 파일 이름 처리 |
| `src/export.ts`, `src/document.css` | 저장한 HTML과 인쇄 문서의 모양 |
| `src/main.ts`, `src/app.css` | 화면과 동작 |
| `src/desktop.ts`, `src-tauri/` | Windows 설치판에만 있는 파일 열기, 덮어쓰기, 창 닫기 확인 |
| `vite.config.ts` | 단일 파일 빌드와 콘텐츠 보안 정책(CSP) |
| `scripts/package.ts` | Windows ZIP, 설명서, 라이선스 고지 생성 |

## Windows 설치판

`main`에 올리면 **Actions > Windows 설치 파일**이 Windows에서 설치 파일을 만들고, 실제로 설치, 실행, 제거하며 검사합니다. Windows PC에서 직접 만들려면 [Rust와 C++ 빌드 도구](https://tauri.app/start/prerequisites/)를 갖춘 뒤 `npm run installer`를 실행합니다. `npm run test:desktop`은 이미 설치된 MarkFlow를 검사합니다.

- 현재 사용자에게만 설치하므로 관리자 권한이 필요 없습니다.
- 화면은 Windows의 WebView2로 표시합니다. Windows 11에는 들어 있고, 없는 PC에서는 설치 프로그램이 인터넷에서 받아 설치합니다.
- 코드 서명을 하지 않아 처음 실행할 때 SmartScreen 안내가 나올 수 있습니다.

새 버전은 `package.json`의 `version`을 올려 `main`에 올리면 됩니다. 검사를 통과하면 그 버전의 릴리스 초안이 만들어지고, **Releases**에서 내용을 확인한 뒤 공개합니다.

## GitHub Pages 배포

1. 이 소스를 저장소의 `main` 브랜치에 올립니다.
2. 저장소 **Settings > Pages > Build and deployment**에서 Source를 **GitHub Actions**로 선택합니다.
3. **Actions > 테스트와 배포**를 실행하거나 `main`에 새로 올립니다. 테스트를 모두 통과해야 배포됩니다.
4. `https://nabilera1.github.io/MarkFlow/`에서 확인합니다. Windows ZIP은 실행 결과의 Artifacts에서 받습니다.

비공개 저장소에서 Pages를 쓰려면 유료 GitHub 요금제가 필요할 수 있습니다.

### 이전 버전으로 되돌리기

- **빠른 방법**: Actions에서 마지막으로 정상이던 실행을 열고 **Re-run all jobs**를 누릅니다. 그 시점의 소스로 다시 배포됩니다. 오래된 실행은 다시 실행할 수 없습니다.
- **기록을 남기는 방법**: 문제가 된 커밋을 `git revert <커밋>`으로 되돌려 `main`에 올립니다.

## 개인정보와 보안

- CSP의 `default-src 'none'`이 문서의 네트워크 요청을 막습니다. 페이지에 들어 있는 스크립트와 스타일만 해시로 허용합니다.
- 원시 HTML은 글자로 표시하고, 변환 결과는 DOMPurify 허용 목록으로 다시 정제합니다.
- 이미지는 대체 텍스트로 표시합니다. 링크는 `http`, `https`, `mailto`, `tel`, 문서 안 제목만 연결합니다.
- 설치판의 화면 코드는 사용자가 직접 고른 파일만 읽고 쓸 수 있습니다.
- 브라우저에 저장하는 값은 화면 모드(라이트, 다크) 하나뿐입니다.

## 지원하지 않는 기능

HTML에서 Markdown으로 변환, DOCX, 이미지, 수식, Mermaid, 일괄 변환은 아직 없습니다.

## 라이선스

[MIT](LICENSE). 포함된 오픈 소스의 고지는 배포 파일의 `THIRD_PARTY_NOTICES.txt`에 있습니다.
