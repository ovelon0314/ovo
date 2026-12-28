// 스토리와 레벨.
//
// 스테이지는 "방"을 이어 붙여 만든다. 방 하나에 생각할 거리 하나만 담고, 새것은 안전하게 배우고 → 섞어 보고 → 시험받는 순서로 놓는다.
// 방 안의 숫자는 그 방의 왼쪽 끝에서 잰 가로 위치(도트 칸)이다.
//   w    : 방의 폭
//   foes : [종류, 위치]        종류는 straw 허수아비 / walker 낫탈 / archer 활탈 / heavy 장승 / lantern 초롱 / boss 천둥탈
//   gaps : [시작, 끝]          낭떠러지. 160칸까지는 돌진으로 건너고, 더 넓으면 초롱을 밟는 연속 베기가 필요하다
//   gate : true                방 끝에 금줄. 앞 금줄부터 여기까지의 적을 모두 베면 풀리고 되살아나는 지점이 된다. 체력도 한 칸 찬다
//   tree : 위치                벼락나무. 옆에 서면 번개가 가득 찬다. 되살아나는 지점이기도 하다
//   tip  : [위치, 글]          그 자리를 지나면 화면 위에 뜬다
//   arena: [시작, 끝]          보스가 싸우는 자리
// par : 이 시간(초) 안에 끝내면 별 하나
globalThis.Ovo = globalThis.Ovo || {};

{
  const ME = "번개 검사", URE = "우레", MASK = "천둥탈", POST = "장승";

  function build({ rooms, ...stage }) {
    const out = { start: 90, foes: [], gaps: [], gates: [], trees: [], tips: [], ...stage };
    let x = 0;
    for (const r of rooms) {
      for (const [type, at] of r.foes || []) out.foes.push([type, x + at]);
      for (const [a, b] of r.gaps || []) out.gaps.push([x + a, x + b]);
      if (r.tree) out.trees.push(x + r.tree);
      for (const [at, text] of r.tips || []) out.tips.push([x + at, text]);
      if (r.arena) out.arena = r.arena.map((v) => x + v);
      x += r.w;
      if (r.gate) out.gates.push(x - 10);
    }
    out.width = x;
    return out;
  }

  Ovo.prologue = [
    ["", "억새골 사람들은 천둥으로 철을 셌다. 번개가 먼저 가고, 천둥이 뒤따라와 비를 불렀다."],
    ["", "지난여름부터 번개만 치고 천둥이 오지 않았다. 비가 끊겼고, 소리를 잃은 번개는 들판을 떠돌다 허수아비의 탈 속에 깃들었다."],
    ["", "벼락을 맞고도 살아남은 검사가 산으로 향한다. 꼭대기에는 천둥지기 우레가 있다. 함께 칼을 배웠고, 지난여름 말없이 떠난 벗이다."],
  ];

  Ovo.stages = [
    {
      id: "field", name: "억새벌", theme: "field", par: 45,
      rooms: [
        { w: 330, foes: [["straw", 260]], tips: [[50, "{move} 달리기"], [150, "{slash} 돌진 베기. 지나친 탈은 칼을 넣는 순간 갈라진다"]] },
        { w: 330, foes: [["straw", 110], ["straw", 142], ["straw", 270]] },                                   // 한 번에 둘
        { w: 300, gaps: [[110, 190]], foes: [["straw", 240]], tips: [[10, "틈은 달려서 건널 수 없다. 가장자리에서 돌진하자"]] },
        { w: 340, foes: [["walker", 210]], gate: true, tips: [[20, "낫을 치켜들면 곧 내려친다. 돌진하는 동안은 맞지 않는다"]] },
        { w: 370, foes: [["walker", 140], ["straw", 185], ["walker", 235]], gate: true },
        { w: 340, gaps: [[90, 190]], foes: [["walker", 270]] },                                               // 건너자마자 만난다
        { w: 440, foes: [["straw", 140], ["walker", 176], ["straw", 212], ["walker", 248], ["straw", 284]], gate: true,
          tips: [[10, "번개 세 칸이 차면 {chain} 연속 베기"]] },
        { w: 320, gaps: [[80, 180]], foes: [["straw", 230], ["straw", 262]] },
        { w: 480, foes: [["walker", 120], ["walker", 160], ["straw", 205], ["walker", 300], ["walker", 340], ["walker", 380]], gate: true },
        { w: 150 },
      ],
      intro: [[ME, "탈이 씌었구나. 베어 줄 테니 하늘로 돌아가."]],
      outro: [["", "갈라진 탈에서 번개 한 줄기가 빠져나와 산 쪽으로 달아났다. 모두 같은 곳으로 간다."]],
    },
    {
      id: "pines", name: "솔숲길", theme: "pines", par: 55,
      rooms: [
        { w: 390, foes: [["walker", 210], ["walker", 290]] },
        { w: 370, foes: [["archer", 270]], gate: true, tips: [[0, "활탈이 붉게 겨누면 쏜다. 돌진하면 화살도 베어 낸다"]] },
        { w: 390, gaps: [[130, 220]], foes: [["archer", 310]] },                                              // 틈 너머에서 쏜다
        { w: 410, foes: [["walker", 140], ["walker", 180], ["archer", 300]], gate: true },
        { w: 130, tree: 60, tips: [[0, "벼락나무 옆에 서면 번개가 가득 찬다"]] },
        { w: 430, foes: [["archer", 120], ["walker", 220], ["walker", 260], ["archer", 350]], gate: true },   // 앞뒤로 화살
        { w: 420, gaps: [[60, 160], [240, 340]], foes: [["walker", 200]] },                                   // 좁은 섬에 낫탈
        { w: 400, foes: [["archer", 120], ["archer", 200], ["archer", 290]], gate: true },
        { w: 490, gaps: [[70, 170], [250, 350]], foes: [["archer", 210], ["archer", 430]] },
        { w: 130, tree: 60 },
        { w: 500, foes: [["walker", 120], ["walker", 152], ["archer", 205], ["walker", 255], ["walker", 295], ["archer", 360], ["archer", 410]], gate: true },
        { w: 150 },
      ],
      intro: [["", "솔숲에서는 북소리가 들려야 했다. 우레가 비를 부르던 북이다. 오늘은 활시위 소리뿐이다."]],
      outro: [["", "숲 끝에 부러진 북채가 떨어져 있었다. 우레의 것이다."], [ME, "누가 부러뜨린 게 아니야. 제 무릎에 대고 꺾었어."]],
    },
    {
      id: "totems", name: "장승고개", theme: "totems", par: 70,
      rooms: [
        { w: 370, foes: [["heavy", 260]], gate: true, tips: [[60, "장승은 세 번 베어야 쓰러진다. 내려치고 나면 빈틈이 생긴다"]] },
        { w: 430, gaps: [[230, 330]], foes: [["walker", 130], ["walker", 170]] },
        { w: 390, tree: 60, foes: [["heavy", 230]], gate: true, tips: [[0, "연속 베기는 굳센 상대를 여러 번 벤다"]] },
        { w: 410, foes: [["walker", 150], ["heavy", 215], ["walker", 285]], gate: true },
        { w: 450, gaps: [[80, 180]], foes: [["archer", 270], ["heavy", 340]], gate: true },
        { w: 430, foes: [["heavy", 180], ["heavy", 310]], gate: true },
        { w: 450, gaps: [[70, 170], [270, 370]], foes: [["heavy", 200]] },                                    // 섬 위의 장승. 건너자마자 만나고 물러설 자리가 좁다
        { w: 540, tree: 60, foes: [["walker", 160], ["walker", 192], ["walker", 224], ["heavy", 285], ["walker", 345], ["walker", 377], ["archer", 450]], gate: true },
        { w: 480, foes: [["heavy", 160], ["archer", 260], ["heavy", 360]], gate: true },
        { w: 150 },
      ],
      intro: [[POST, "돌아가라. 천둥지기가 길을 닫으라 했다."], [ME, "우레가?"], [POST, "소리를 내면 마을이 탄다고 했다."]],
      outro: [[POST, "그 아이는 천둥을 훔친 게 아니다. 삼킨 게다."]],
    },
    {
      id: "clouds", name: "구름다리", theme: "clouds", par: 65,
      rooms: [
        { w: 490, tree: 110, gaps: [[200, 420]], foes: [["lantern", 310]], tips: [[60, "초롱은 징검다리다. 번개를 채우고 벼랑 끝에서 {chain} 연속 베기"]] },
        { w: 310, foes: [["walker", 110], ["walker", 160]], gate: true },
        { w: 570, tree: 50, gaps: [[130, 490]], foes: [["lantern", 230], ["lantern", 335], ["lantern", 430]], tips: [[0, "초롱은 베여도 곧 다시 켜진다"]] },
        { w: 390, foes: [["archer", 130], ["heavy", 220]], gate: true },
        { w: 590, gaps: [[60, 160], [270, 530]], tree: 245, foes: [["archer", 192], ["lantern", 370], ["lantern", 460]] },  // 돌진으로 섬에, 섬에서 초롱으로
        { w: 390, foes: [["walker", 120], ["walker", 152], ["walker", 184], ["archer", 270]], gate: true },
        { w: 840, tree: 50, gaps: [[130, 640]], foes: [["lantern", 225], ["lantern", 320], ["lantern", 415], ["lantern", 500], ["lantern", 580], ["archer", 750]], gate: true },
        { w: 500, tree: 50, foes: [["walker", 160], ["heavy", 215], ["walker", 270], ["walker", 305], ["heavy", 375]], gate: true },
        { w: 150 },
      ],
      intro: [["", "구름 위에 청사초롱이 떠 있다. 우레와 둘이 밤마다 띄우던 것이다."], [ME, "길을 잃으면 이걸 밟고 오라고 했지."]],
      outro: [["", "마지막 초롱에는 우레의 글씨가 적혀 있었다. '오지 마.' 그런데도 불은 모두 켜져 있었다."]],
    },
    {
      id: "summit", name: "천둥마루", theme: "storm", par: 90,
      rooms: [
        { w: 450, foes: [["walker", 210], ["archer", 300], ["heavy", 360]], gate: true },
        { w: 370, gaps: [[80, 180]], foes: [["walker", 250], ["walker", 290]] },
        { w: 430, tree: 60, foes: [["heavy", 180], ["walker", 240], ["walker", 272], ["archer", 340]], gate: true },
        { w: 200, tree: 90, tips: [[120, "땅을 치는 물결과 벼락은 돌진으로 뚫는다. 연속 베기를 맞히면 비틀거린다"]] },
        { w: 660, arena: [30, 640], foes: [["boss", 430]] },
      ],
      intro: [["", "산꼭대기에는 하늘만큼 큰 짚더미가 북 앞에 앉아 있었다."]],
      boss: {
        wake: [[MASK, "왔구나. 가장 빠른 번개가, 가장 늦게."], [ME, "우레, 그 탈 벗어."], [MASK, "벗으면 지난여름 그 벼락이 마을에 떨어진다. 너 하나 맞은 걸로 끝나지 않아."]],
        rage: [[MASK, "안에서 북이 울린다. 더는 못 삼켜."], [ME, "그럼 뱉어. 번개는 내가 받을게. 너는 소리만 내."]],
      },
      outro: [],
    },
  ].map(build);

  Ovo.ending = [
    ["", "탈이 갈라지고, 한 철 동안 삼킨 천둥이 한꺼번에 터졌다."],
    ["", "벼락은 검사의 칼을 타고 들판의 벼락나무로 흘러갔다. 집 한 채 타지 않았다."],
    [URE, "늦었지?"],
    [ME, "천둥은 원래 늦게 와."],
    ["", "그날 아침, 억새골에 비가 내렸다."],
  ];
}
