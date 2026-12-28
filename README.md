# ovo

## city: 코드로 만든 도심 장면

![황금빛 시간대의 도심](city/renders/downtown.png)

블렌더에서 파이썬 코드만으로 만든 도심 정지 이미지입니다. 내려받은 3D 모델이나 텍스처는 쓰지 않았습니다.

| 파일 | 하는 일 |
|---|---|
| `city/downtown.py` | 재질, 거리 배치, 차량, 조명, 카메라, 렌더링 |
| `city/geo.py` | 건물, 옥상 설비, 나무, 사람 등 형태 생성 |
| `city/post.py` | 빛 번짐, 비네팅, 색보정 (다시 렌더링하지 않고 따로 실행 가능) |

### 내 컴퓨터에서 실행

[Blender](https://www.blender.org/download/) 5.3 이상을 설치하고 저장소 폴더에서 실행합니다.

```bash
# 빠른 미리보기
blender -b --factory-startup -P city/downtown.py -- --out preview.png --width 960 --height 540 --samples 16 --gpu

# 4K 최종본
blender -b --factory-startup -P city/downtown.py -- --out downtown_4k.png --width 3840 --height 2160 --samples 256 --gpu
```

`--gpu`를 붙이면 GPU를 찾아 쓰고, 없으면 CPU로 렌더링합니다. Windows나 macOS에서 `blender` 명령을 찾지 못하면 설치된 실행 파일의 전체 경로를 쓰세요.

Blender 앱 없이 파이썬 3.13으로도 됩니다.

```bash
pip install bpy==5.3.1 numpy
python city/downtown.py --out downtown.png
```

### 바꿔보기

```bash
--seed 23                          # 다른 건물 배치
--set SUN_EL=8 SUN_AZ=-10          # 해 높이와 방향(도)
--set CAM=-1.5,-112,90 LENS=35     # 카메라 위치(m)와 렌즈(mm)
--set FOG_DENSITY=.0004            # 안개 옅게
--blend city.blend                 # 블렌더에서 직접 열어 편집할 파일 저장
```
