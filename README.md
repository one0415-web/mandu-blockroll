# 만두 블록롤 (Mandu Blockroll)

블록을 굴려서 **골인 구멍**에 세워 넣는 아이소메트릭 3D 퍼즐 PWA. 80판 수록.

## 규칙

- 블록을 굴려 골인 구멍(노랑)에 **세워서** 도착하면 클리어.
- **스위치(빨강)** 를 밟으면 **다리(청록)** 가 켜지거나 꺼진다. 꺼진 다리는 구멍이다.
- **균열 타일(주황)** 위에 세워서 서면 무너진다. 누워서 지나가야 한다.
- **포털(보라)** 은 세워서 올라서면 짝 포털로 이동한다.

## 조작

- 폰: 손가락 밀기 (스와이프)
- PC: 방향키 / WASD, `Z` 되돌리기, `R` 다시

## 구성

| 파일 | 설명 |
|---|---|
| `index.html` | 게임 본체 (캔버스 렌더링, UI, 사운드) |
| `levels.js` | 80판 레벨 데이터 (BFS 솔버로 검증됨) |
| `manifest.webmanifest`, `sw.js` | PWA 설치·오프라인 지원 |
| `make-icons.js` | 아이콘 생성 (`node make-icons.js`) |
| `tools/gen-levels.js` | 레벨 생성기 + 솔버 (`node tools/gen-levels.js levels.js`) |

## 배포

https://one0415-web.github.io/mandu-blockroll/
