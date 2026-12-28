# 번개 검사

달밤의 억새밭에서 짚단을 베는 픽셀아트 액션 게임입니다. 설치할 것 없이 `index.html`을 브라우저로 열면 실행됩니다.

| 동작 | 키보드 | 터치 |
|---|---|---|
| 달리기 | `←` `→` 또는 `A` `D` | 왼쪽 패드 |
| 돌진 베기 | `X`, `Space`, `J` 또는 화면 클릭 | 베기 버튼 |

- 표적은 지나친 순간이 아니라 **칼을 칼집에 넣는 순간** 한꺼번에 갈라집니다.
- 웅크리는 동안에는 방향을 바꿀 수 있고, 납도 직전에 누르면 다음 베기로 이어집니다.

## 그림 바꾸기

지금 그림은 `tools/make_sprites.py`가 그린 임시 도트입니다. 그림을 바꿀 때는 `assets/`에 파일을 넣고 `src/config.js`의 `sprites`만 고치면 됩니다.

그림 형식은 다음과 같습니다.

- 프레임을 가로로 한 줄로 이어 붙인 PNG, 투명 배경
- 캐릭터는 오른쪽을 보고, 1칸이 1픽셀인 원본 크기
- 캐릭터 키는 32칸 안팎

[픽셀바나나](https://github.com/pkid9212/pixelbanana-skills)의 `pixelbanana-anim`이 만드는 `<이름>_sheet.png`가 이 형식입니다. 예를 들어 폭 256, 높이 40짜리 4장 공격 시트를 `assets/my_attack.png`로 넣었다면 이렇게 씁니다.

```js
slash: {
  src: "assets/my_attack.png", frames: 4,
  origin: [32, 39],   // 한 칸(64x40) 안에서 발이 땅에 닿는 점. 보통 [칸 폭 ÷ 2, 높이 - 1]
  phases: { windup: [0], dash: [1], cut: [2], sheath: [3] },
},
```

캐릭터가 땅에서 뜨거나 묻혀 보이면 `origin`의 두 번째 숫자를, 좌우로 밀려 보이면 첫 번째 숫자를 조절하세요.

`node --test`를 실행하면 그림 크기와 프레임 수가 설정과 맞는지도 확인합니다.

## 조작감 바꾸기

달리기 속도, 돌진 거리, 단계별 시간, 표적 위치도 모두 `src/config.js`에 있습니다.

## 파일

| 파일 | 하는 일 |
|---|---|
| `src/config.js` | 그림과 조작감 설정 |
| `src/sim.js` | 게임 규칙 (화면과 무관한 계산) |
| `src/scene.js` | 배경 |
| `src/render.js` | 캐릭터, 표적, 번개 이펙트 |
| `src/main.js` | 키보드와 터치 입력, 게임 진행 |
| `tests/sim.test.js` | 규칙과 그림 설정 시험 (`node --test`) |
| `tools/make_sprites.py` | 임시 도트 생성 (`python3`, `pillow` 필요) |

글꼴은 [갈무리](https://github.com/quiple/galmuri)(OFL)를 인터넷에서 불러옵니다. 오프라인에서는 기본 글꼴로 보입니다.
