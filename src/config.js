// 그림과 조작감 설정. 그림을 바꾸거나 속도를 조절할 때는 이 파일만 고치면 된다.
globalThis.Ovo = globalThis.Ovo || {};

Ovo.config = {
  // 동작별 그림. 파일은 프레임을 가로로 한 줄로 이어 붙인 PNG(투명 배경)이고, 캐릭터는 오른쪽을 본다.
  //   frames : 프레임 수 (한 칸의 폭 = 그림 폭 ÷ frames)
  //   fps    : 초당 프레임 수 (반복 동작만)
  //   origin : 한 칸 안에서 캐릭터가 땅을 딛는 점 [x, y]
  sprites: {
    idle: { src: "assets/hero_idle.png", frames: 4, fps: 5, origin: [40, 49] },
    run: { src: "assets/hero_run.png", frames: 8, fps: 14, origin: [40, 49] },
    slash: {
      src: "assets/hero_slash.png", frames: 9, origin: [40, 49],
      // 돌진 베기의 단계마다 보여 줄 프레임 번호 (0부터). 장수가 다른 그림으로 바꾸면 여기만 맞춘다.
      phases: { windup: [0, 1, 2], dash: [3, 4], cut: [5, 6], sheath: [7, 8] },
    },
    // 0 온전 / 1 밑동 / 2 잘린 윗부분 / 3 쓰러진 윗부분
    target: { src: "assets/target.png", frames: 4, origin: [20, 37] },
  },

  // 길이는 도트 칸, 시간은 초
  hero: { runSpeed: 135, accel: 1100, friction: 1500 },
  slash: {
    distance: 150,
    time: { windup: 0.24, dash: 0.085, cut: 0.17, sheath: 0.34 },
    clickAt: 0.5,      // 납도 단계의 어느 지점에서 "찰칵" 하고 베인 표적이 갈라지는가 (0~1)
    freeze: 0.1,       // 갈라지는 순간 화면이 멈추는 시간
    buffer: 0.22,      // 조금 일찍 누른 입력을 기억해 두는 시간
  },
  world: {
    width: 1180,
    start: 150,
    targets: [250, 470, 505, 700, 850, 885, 920, 1080],
    respawn: 2.4,
  },
};
