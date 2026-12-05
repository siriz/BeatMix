# BeatMix — Design Spec

`.vscode/references/` 의 4개 참고 이미지에서 **정보 구조와 인터랙션**을 가져오고, 베이스 디자인은 "**Warm Studio**" 방향으로 다르게 간다.
참고 이미지와 구별되는 핵심 차이: 따뜻한 차콜 배경 + 코랄 액센트, **원형 패드** 스텝, 트랙 **색 칩 + 악기 아이콘**, **우측 사이드 패널**, 부드러운 그림자의 둥근 카드.

| 참고 이미지 | 가져오는 것 | 달리 가는 것 |
|---|---|---|
| `…-2880x1800.gif` | 상단 바/툴바/그리드 정보 구조, 트랙 액션, M/S | 사각 막대 → 원형 패드, 하단 패널 → 우측 패널, 무채색 → 웜 팔레트 |
| `…-1400x884.avif` | Export 드롭다운 항목 구성 | 메뉴 라운드·그림자 강화 |
| `…-1032x652.avif` | 트랙 프리셋 서브메뉴 목록(1+3, Four on the floor…) | — |
| `…-1036x654.avif` | FX 카드 그리드 구성(Envelope, EQ, Drive…) | 카드 라운드 12px, 아날로그 노브 |

---

## 1. 디자인 원칙
1. **Warm dark, 색은 데이터에만**: 배경·컨트롤은 따뜻한 차콜/모카 계열, 색상은 트랙 식별과 활성 상태에만 사용한다.
2. **패드가 곧 값**: 원형 패드의 채운 원 크기·밝기·글로우 = 벨로시티. 별도 숫자 없이도 세기를 읽을 수 있어야 한다.
3. **악기는 아이콘으로**: 트랙은 색 칩 + 악기 글리프로 한눈에 식별. 파일명은 보조 정보로 내린다.
4. **둥근 카드 + 부드러운 깊이**: 그리드·사이드 패널·툴바는 라운드 카드(12–16px)에 어두운 낙하 그림자. 아날로그 장비 느낌.
5. **선택 트랙 = 채운 칩**: 선택된 트랙은 칩이 트랙 색으로 채워지고 행 배경에 5% 트랙 색이 깔린다. 우측 패널 전체가 그 트랙 색을 따른다.

---

## 2. 디자인 토큰 (`css/tokens.css`)

### 2.1 색상 — 표면/텍스트
| 토큰 | 값 | 용도 |
|---|---|---|
| `--bg-app` | `#120f0c` | 앱 최외곽 배경 |
| `--surface-0` | `#1a1612` | 그리드 카드, 파형 카드, 입력 필드 |
| `--surface-1` | `#231e18` | 사이드 패널, 툴바, 패턴 네비 바 |
| `--surface-2` | `#2d271f` | 패드 Off, 칩 배경 |
| `--surface-3` | `#3a3228` | 호버, 버튼 배경 |
| `--surface-popup` | `#26201a` | 드롭다운/컨텍스트 메뉴 |
| `--border-subtle` | `rgba(255,235,210,0.07)` | 행 구분선 |
| `--border-strong` | `rgba(255,235,210,0.16)` | Ghost 버튼, M/S 링 |
| `--text-primary` | `#f6efe4` | 제목, 값 |
| `--text-secondary` | `#b3a693` | 라벨, 보조 정보 |
| `--text-muted` | `#9c8f7f` | 비활성, 파일명, 힌트 (surface-1 위 5.2:1 — 10px 힌트 텍스트도 AA 충족) |
| `--text-inverse` | `#1a1612` | 액센트/트랙 색 배경 위 텍스트 |

### 2.2 색상 — 액센트 & 상태
| 토큰 | 값 | 용도 |
|---|---|---|
| `--accent` | `#ff8a5b` | 브랜드/기본 액센트(코랄). 재생 버튼, Solo On, 미터, 글로벌 노브 |
| `--accent-dim` | `rgba(255,138,91,0.18)` | 액센트 배경 |
| `--focus-ring` | `#8ec5ff` | 키보드 포커스(웜 팔레트와 대비되는 쿨 톤) |
| `--danger` | `#ff5c6c` | 삭제, 오류 |
| `--warning` | `#f2b74a` | 경고, 잠금, 미저장 표시 |
| `--success` | `#8fd694` | 검증 성공 |
| `--playhead` | `rgba(255,220,180,0.14)` | 재생 중 패드 외곽 링 |

### 2.3 색상 — 트랙 팔레트
패드 On, 칩, 파형, 노브 아크·포인터, 레이어 칩에 동일하게 적용. 웜 배경 위에서 채도·명도가 높은 색으로 구성.

| 인덱스 | 토큰 | 값 | 기본 킷 매핑 |
|---|---|---|---|
| 0 | `--track-0` | `#ffd166` | Crash (골드) |
| 1 | `--track-1` | `#6ecff6` | Hi-hat Open (스카이) |
| 2 | `--track-2` | `#c084fc` | Tom Low (바이올렛) |
| 3 | `--track-3` | `#e8d5b7` | Tom High (샌드) |
| 4 | `--track-4` | `#7dd3a0` | Hi-hat Closed (민트) |
| 5 | `--track-5` | `#ff9f6e` | Clap (피치) |
| 6 | `--track-6` | `#ff6b8a` | Snare (로즈) |
| 7 | `--track-7` | `#e07a5f` | Kick (테라코타) |
| 8 | `--track-8` | `#5eead4` | 틸 |
| 9 | `--track-9` | `#a3e635` | 라임 |
| 10 | `--track-10` | `#f472b6` | 핑크 |
| 11 | `--track-11` | `#93c5fd` | 블루 |

- 패드 **Off**는 `--surface-2` 배경에 트랙 색 22% 링(`box-shadow: inset 0 0 0 1.5px color-mix(track 22%, transparent)`). 박자 첫 패드는 38%.
- 선택 트랙은 `--track-color`를 CSS 변수로 사이드 패널에 전달한다.

### 2.4 타이포그래피
| 토큰 | 값 |
|---|---|
| `--font-sans` | `"Inter", "Pretendard", system-ui, sans-serif` |
| `--font-mono` | `"JetBrains Mono", "SF Mono", Consolas, monospace` |
| `--fs-xs` | `10px` — 툴바 라벨, 트랙 파일명, 노브 값 |
| `--fs-sm` | `12px` — 노브 라벨, 메뉴 항목, 보조 텍스트 |
| `--fs-md` | `14px` — 기본 본문, 버튼 |
| `--fs-lg` | `18px` — 패턴 제목, 탭 |
| `--fs-xl` | `22px` — 로고 |
| `--tracking-wide` | `0.08em` — 대문자 모노 라벨 |
| `--lh-tight` | `1.2` |

규칙
- 툴바 액션(`STOP`, `RANDOMIZE`…), 트랙 파일명, 하단 패널 제목: `--font-mono`, 대문자, `--fs-xs`, `--tracking-wide`.
- 노브 값(`-4.8 dB`): `--font-mono`, `--fs-xs`. 노브 라벨(`Volume`): `--font-sans`, `--fs-sm`.
- 패턴 제목(`Live Drum Kit - Bold 120 Bpm *`): `--font-sans`, `--fs-lg`, weight 600. 미저장 시 ` *` 접미.

### 2.5 간격 / 크기
| 토큰 | 값 |
|---|---|
| `--space-1` … `--space-8` | `4, 8, 12, 16, 24, 32, 48, 64px` |
| `--radius-xs` | `2px` — 스텝 셀 |
| `--radius-sm` | `4px` — 버튼, 입력 |
| `--radius-md` | `8px` — 패널, 카드, 메뉴 |
| `--radius-lg` | `12px` — 상단 패턴 네비 바 |
| `--radius-pill` | `999px` |
| `--topbar-h` | `64px` |
| `--toolbar-h` | `48px` |
| `--track-h` | `72px` — 그리드 행 높이 |
| `--track-gap` | `12px` |
| `--step-w` | `28px` (min 18px, 16스텝 기준 가변) |
| `--step-gap` | `4px` |
| `--beat-gap` | `20px` — 4스텝 그룹 사이 |
| `--track-label-w` | `120px` |
| `--track-ms-w` | `80px` |
| `--track-actions-w` | `200px` |
| `--bottom-panel-h` | `220px` |
| `--knob-size` | `72px` (컴팩트 `44px`) |
| `--shadow-popup` | `0 8px 24px rgba(0,0,0,0.6)` |

### 2.6 모션
| 토큰 | 값 |
|---|---|
| `--dur-fast` | `80ms` — 스텝 토글, 호버 |
| `--dur-base` | `160ms` — 패널 전환, 메뉴 |
| `--dur-slow` | `280ms` — 드로어 슬라이드 |
| `--ease-out` | `cubic-bezier(0.2, 0.8, 0.2, 1)` |

- 재생 헤드 이동은 transition 없이 즉시 이동(타이밍 정확성).
- 스텝 트리거 시 셀 `scale(1.06)` → 원복(`--dur-fast`), `prefers-reduced-motion`이면 생략.

---

## 3. 레이아웃

### 3.1 전체 구조 (데스크톱 ≥ 1024px)
```
┌──────────────────────────────────────────────────────────────────────┐
│ TopBar (64)  [logo]   [◀ ▶  Pattern Title *  Save]   [Global FX][▌▌]  │
├──────────────────────────────────────────────────────────────────────┤
│ Toolbar (48) Pads  Sequencer   ▢STOP ⇄RANDOMIZE ✕CLEAR ⎘EXPORT 🔒LOCK   Swing[0%] BPM[120] │
├──────────────────────────────────────────────────────────────────────┤
│ LayerBar (36, 선택) [● Base Beat][● Percussion][+ Layer][Flatten]      │
├──────────────────────────────────────────────────────────────────────┤
│ Sequencer Grid (flex: 1, scroll-y)                                    │
│ ▎label  M S │ ▮▯▯▯ ▯▯▯▯ ▯▯▯▯ ▯▯▯▯ │ ılı ⇄ ✕ ⎘ ⋮                          │
│ ...                                                                    │
├──────────────────────────────────────────────────────────────────────┤
│ BottomPanel (220)  TRACK_NAME                              ALL FX →    │
│ [ waveform ────────────── ] │ (Vol)(Pitch)(Gain)(Mix)(Reverb)(Delay)   │
├──────────────────────────────────────────────────────────────────────┤
│ Footer (28)  Generated by HWANG, Powered by AI.            [🌐 English ▾] │
└──────────────────────────────────────────────────────────────────────┘
   Drawer(우측 슬라이드, 420px): FX 체인 / AI 어시스트 / 프리셋
```

- 앱 컨테이너: `max-width: 1600px`, 가운데 정렬, `padding: 0 var(--space-5)`. 그리드 행: `topbar / toolbar / knobs / layers / grid(1fr) / footer(auto)`.
- 그리드 영역만 세로 스크롤. 상단/툴바/하단 패널·푸터는 고정.
- 그리드 3열 구성: `[label+MS 200px] [steps 1fr] [actions 200px]` — CSS Grid.

### 3.2 반응형 (구현 기준)
| 폭 | 변화 |
|---|---|
| ≥ 1440 | **패널 도킹**: 드로어가 기본으로 열려(Master FX 탭) 앱 오른쪽에 붙고 앱이 옆으로 줄어든다(`body.drawer-open .app { padding-right: drawer + 24px; max-width: 1600 + drawer }`, 그림자 없음). 드로어 폭은 1440–1699px에서 360px, 1700px 이상에서 420px. 1700px 미만에서는 드로어가 열린 동안 Generate 힌트 텍스트를 숨긴다. 줄어든 폭에는 아래 컨테이너 규칙이 그대로 적용된다(1440px + 360 = 콘텐츠 1032px → 컴팩트 배치). ✕로 닫으면 가장자리 탭만 남고, 선택은 `beatmix:panel`에 저장된다. |
| ≤ 1439 | **패널 접힘**: 드로어는 닫혀 있고 화면 오른쪽 가장자리의 세로 탭(`.edge-tab`, §4.12)만 보인다. 탭(또는 노브 스트립의 FX 버튼)을 누르면 드로어(360px)가 앱 위로 오버레이된다. 토스트는 드로어 왼쪽으로 이동. 폭이 1440px 아래로 줄면 자동으로 접히고, 다시 넓어지면 (닫아 두지 않았다면) 다시 도킹된다. |
| 앱 콘텐츠 폭 ≤ 1231 (뷰포트 ≤ 1279, 또는 드로어 옆에서 줄어든 경우) | 툴바 툴은 Play만 라벨, 나머지 아이콘(진행 중인 Export는 라벨 유지). 트랙 액션 5개 → `⋮`. |
| 앱 콘텐츠 폭 ≤ 975 (뷰포트 768–1023 태블릿) | 상단바: 로고 워드마크 숨김, 패턴 네비 `minmax(0,1fr)`. 툴바 높이 자동 + 액션/필드 줄바꿈. 노브 스트립 줄바꿈. 그리드는 가로 스크롤. |
| < 768 | 지원 범위 외. 안내 메시지 표시(`.app[data-too-small]`, 현재 언어) |

반응형 규칙은 `.app`을 컨테이너(`container: app / inline-size`)로 두고 `@container app (max-width: …)`로 쓴다(`css/layout.css`, `components.css`). 앱 콘텐츠 폭 = min(뷰포트, 1600) − 48 − (드로어가 옆에 있으면 360/420). `.app`의 열은 `minmax(0, 1fr)`이라 어떤 행도 콘텐츠 박스보다 넓어지지 않는다.

레이아웃 실측(`tools/ux-audit.cjs`): 800·1024·1280·1440·1600·1920px, 드로어 열림/닫힘 모두 페이지 가로 넘침 0px.

---

## 4. 컴포넌트

### 4.1 TopBar
- **로고**: 4개 원 아이콘(`--accent`) + `BeatMix` 워드마크 `--fs-xl` weight 700.
- **패턴 네비 바**: `--surface-1`, `--radius-pill`, 높이 48px, 중앙 배치(최대 폭 840px). 5열 `auto auto 1fr auto auto`.
  - 좌: `◀ ▶` 이전/다음 패턴(아이콘 버튼 32px) — 내장 프리셋 → 저장 패턴 순으로 순환.
  - 중: 패턴 제목 + ` *`(미저장, `--warning`). 클릭 시 인라인 편집(input으로 전환).
  - 우: `Save` 버튼(Ghost `btn--xs`; 미저장이면 텍스트·테두리 `--warning` 40%) + 📁 **라이브러리** 아이콘 버튼(§4.13 다이얼로그).
- **⌨ 도움말 버튼**(우측, 아이콘 32px): 단축키 다이얼로그(+ "시작 안내 다시 보기"). `?` 키와 동일.
- **Master FX 진입점**: 상단바 버튼은 없앴다(2026-12-05). 진입은 오른쪽 도킹 패널 / 가장자리 탭 `.edge-tab`(§4.12) 하나뿐이고, 마스터 체인 개수 배지도 가장자리 탭과 드로어 탭에 붙는다. 배지는 액센트 필(18px, 모노 10px 600).
- **마스터 미터**: 세로 2줄(L/R), 폭 5px 각, 높이 48px, 채움색 `--accent`, 클립 시 상단 `--danger`.

### 4.2 Toolbar
- 좌: **탭** `Pads` / `Sequencer` — `--fs-lg`, 비활성 `--text-secondary`, 활성 `--text-primary` weight 600.
- 중: **액션 그룹** 아이콘 + 대문자 모노 라벨(`--fs-xs`, `--tracking-wide`). 항목 사이 1px `--border-subtle` 세로 구분선, 항목 패딩 `0 var(--space-4)`.
  - `⏮`(아이콘 전용 `.tool--icon`, 재생 위치 마커를 1번 마디로 / 재생 중이면 처음부터 다시. 마커가 0이고 정지 중이면 `disabled`).
  - `PLAY ▷` / `STOP ▢`(토글, 재생 중 라벨·아이콘 교체, 아이콘 `--accent`). Play는 재생 위치 마커(`state.playFrom`)부터, Stop은 마커로 되돌아온다.
  - `RANDOMIZE ⇄`, `CLEAR ✕`, `EXPORT ⎘`(드롭다운, 헤더로 묶음: **오디오** WAV / MP3 192 kbps · **패턴** JSON 파일 / JSON 클립보드 / 공유 링크), `LOCK 🔒`(토글, 잠금 시 아이콘 `--warning` + 그리드 `cursor: not-allowed`). 렌더·인코딩 중에는 버튼 라벨이 `Rendering 42%` → `MP3 63%`로 바뀌고 비활성.
  - 1px 구분선(`.toolbar__sep`) 뒤 **Undo ↶ / Redo ↷** 아이콘 전용 툴(`.tool--icon` 36px, 히스토리가 없으면 `disabled` opacity 0.35).
  - 1279px 이하에서는 Play를 제외한 툴이 아이콘만 남는다(단, 진행 중(`.tool--busy`)인 Export는 `Rendering 42%` 라벨 유지).
- 우: **Sig** 셀렉트(4/4, 3/4, 2/4, 5/4, 6/8, 7/8) / **Grid** 셀렉트(1/8, 1/16, 1/32) — `.field__select`: 값 필드와 같은 필 형태·모노 폰트 / **Swing** 값 필드(`0` + `%`) / **BPM** 값 필드 + 탭 템포 버튼 `TAP`.

### 4.3 Sequencer Grid — 타임라인 행
```
 │ 1        0:00     ·    ·    ·   0:01   ·   2      0:02 …  │          ← 룰러(상단 고정): 마디 번호 / 초 라벨 / 박자 눈금
(●) Snare      (M)(S)│ ○○○○●○○○○○○○●○○○│○○○○●○…    │ ılı ⇄ ✕ ⋮
    ▬▬▃▂▁▁▁▁             ↑ 가로 스크롤 영역 (틀 고정: 좌 라벨+M/S, 우 액션)
```
- **칩**: 34px 원, 배경 `color-mix(track 16%, --surface-2)`, 1px 트랙 색 30% 링, 악기 글리프(18px). 선택 시 칩이 `--track-color`로 채워지고 글리프 `--text-inverse`, 3px 헬로.
- **이름 + 미니 파형**: 이름 `--fs-sm` weight 600, 그 아래 96×16px `<canvas>` 파형(트랙 색, 64 피크, `peak^0.55`, 뒷 무음 제거). 파일명은 표시하지 않는다(실시간 합성). 파형 클릭 = 미리듣기, 라벨 클릭 = 트랙 선택. 기본 opacity 0.55, 선택/hover 1.
- **M / S 버튼**: 26px 원, 투명 + `--border-strong` 링. Mute On: `--text-secondary` 배경 + 이름 취소선, 행 opacity 0.4. Solo On: `--accent` 배경, 다른 행 opacity 0.4.
- **틀 고정**: 라벨(200px)·M/S(72px)는 `position: sticky; left`, 액션(168px)은 `sticky; right`, 룰러는 `sticky; top`. 고정 셀은 `--surface-0` 불투명 배경.
- **행 높이** 56px 고정, 행 사이 1px `--border-subtle`. 선택 행은 스텝 영역에 트랙 색 4% 틴트.

### 4.3a Ruler / Playhead
- 룰러 높이 36px, **위 절반 = 시간, 아래 절반 = 음악**. 시간 0 = 스텝 0 셀의 왼쪽 가장자리(패드 중심이 아님) → 120 BPM에서 2초 눈금과 2마디 선이 겹친다.
  - 위: 1초 라벨 `0:01`(`--text-secondary`, 모노 10px, 눈금에 중앙 정렬, `0:00`만 좌측 정렬) + 1초 눈금 14px(액센트 55%). 라벨 없는 초에도 9px 눈금, `--sec-w ≥ 40px`이면 0.5초 6px, `≥ 100px`이면 0.1초 3px 보조 눈금(액센트 30%, `.ruler__track--halves/--tenths` 그라데이션 레이어). 라벨 간격이 56px 미만이면 2/5/10초 단위로 희석.
  - 아래: 마디 눈금 18px `--border-strong` + 마디 번호(`--text-secondary` 600), 박자 눈금 8px + 박자 라벨 `1.2`(`--text-muted` 80%, 박 폭 44px 이상일 때만), 스텝 눈금 3px `--border-subtle`.
- 룰러 포인터: **클릭 = 일시정지 + 재생 위치 마커 이동**(`cursor: pointer`), **드래그 = 가로 스크롤**(4px 임계, `.is-dragging` → `cursor: grabbing`, 포인터 캡처). 툴팁으로 두 동작을 안내.
- **플레이헤드**: 2px `--accent` 세로선 + 8px 글로우, 상단 삼각 핸들. 고정 열 아래로 지나간다(z-index). 재생 중 보이는 영역을 벗어나면 플레이헤드가 좌측 15% 지점에 오도록 페이지 단위로 점프 스크롤.
- **재생 위치 마커**(정지 중): 같은 요소에 `.playhead--paused` — opacity 0.55, 글로우 없음, 패드 링·자동 스크롤 없음. 진행 표시는 `0:04 / 0:16 · bar 3`처럼 마커 위치를 보여주고 바는 마커까지 채운다.

### 4.4 Step Pad (원형, 고정 피치)
패드 지름 `--step-pad`(24px), 중심 간격 `--step-pitch`(34px) 고정 — 시간이 x에 선형으로 대응해 룰러와 정확히 맞는다. **4비트 그룹핑**은 패드 위치를 바꾸지 않고 스텝 영역 배경의 **비트 밴드**(높이 40px, `--beat-band` = 웜 화이트 3.5%, 밴드 사이 8px 갭; 선택 행은 트랙 색 8% 혼합)로 표현하고, 마디 경계는 1px `--border-strong` 세로선.

| 상태 | 스타일 |
|---|---|
| Off | `--surface-2` 원, 링 1.5px 트랙 색 22% (박자 첫 패드 38%) |
| On | 내부 원(`.step__fill`) `scale(0.42 + vel×0.58)`, opacity `0.6 + vel×0.4`, 글로우 `0 0 12px track(vel×45%)` |
| Hover | 배경 `--surface-3` |
| Playhead | 외곽 링 2px `--playhead`; On 패드는 트랙 색 50% 링 + 글로우 강화 |
| Trigger(재생 순간) | `scale(1.14)` 80ms |
| Locked | `cursor: not-allowed` |
| Focus(키보드) / Cursor | `outline: 2px solid --focus-ring; outline-offset: 2px`. 키보드 스텝 커서(`.step--cursor`)도 같은 링을 선택 트랙 행에 표시 |

- 인터랙션(제스처는 첫 5px 이동 방향으로 결정):
  - 클릭 토글(기본 velocity 0.8). 켜진 패드는 pointerup 시점에 꺼진다(세로 드래그와 구분하기 위해).
  - **가로 드래그 = 페인팅**(시작 패드 상태의 반대값으로 연속 칠하기, 다른 행으로도 이어짐). 한 스트로크는 Undo 한 단계.
  - **세로 드래그 = 벨로시티**(위로 90px = Ghost→Accent 전 범위). 드래그 중 패드 위에 **툴팁**(`.step-tip`, `--surface-popup`, 모노 `--fs-xs`, `52%`) 표시. 켜진 패드 호버 시에도 툴팁.
  - 휠로 벨로시티(0.1 단위, 툴팁 갱신), `Shift+클릭` 액센트(1.0).
  - **우클릭** → 포인터 위치 컨텍스트 메뉴: `Accent 100%` / `Normal 80%` / `Ghost 40%`(현재 값에 ✓) / `Off`.
  - 트랙 프리셋 패턴은 1마디 패턴을 전체 타임라인에 타일링. 박자/해상도 변경 시 패드 행이 재구성되고 비트 밴드 폭은 `--steps-per-beat`를 따른다.

### 4.5 Track Actions (행 우측)
아이콘 버튼 5개, 28×28, `--text-secondary` → hover `--text-primary`:
1. `ılı` **프리셋 패턴** — 클릭 시 서브메뉴(참고: Kick › `1 + 3`, `Four on the floor`, `Offset`, `Offset 2`, `Double`, `Double Offset`, `Double Offset 2`). 트랙 종류별 목록 상이.
2. `⇄` 트랙 랜덤화
3. `✕` 트랙 초기화
4. `⎘` 트랙 복제(바로 아래에 `이름 2` / id `snare-2`로 삽입, 복제본이 선택됨)
5. `⋮` 더보기 메뉴 — 위/아래 이동 · 패턴 복사(Ctrl+C) / 붙여넣기(Ctrl+V) / 트랙 복제(Ctrl+D) · **트랙 FX…**(개수 meta) · **레이어**(헤더 + 기본/각 레이어 ✓/새 레이어로…) · **샘플 교체…**(현재 샘플명 meta) · 샘플↔합성 전환 · 트랙 초기화(Del) / 랜덤화 · 삭제(`--danger`). 행 라벨 우클릭으로도 같은 메뉴가 포인터 위치에 열린다. (이름/색상 변경은 미구현)
- **샘플 교체 메뉴**(dense): `이 악기용 샘플` → `다른 샘플` → `내 샘플`(IndexedDB) → `오디오 파일 불러오기…` → (내 샘플이면) 삭제 → 합성음/샘플 전환. 현재 샘플에 ✓.
- **트랙 추가 행**(`.grid__add`, 그리드 맨 아래, 라벨 열에 sticky): `+ 트랙 추가` Ghost 버튼 + 힌트 "오디오 파일을 트랙 행에 끌어다 놓으면…". 메뉴(dense): `드럼 킷 (샘플)` 10 · `퍼커션 / 효과음 (합성)` 7(악기 글리프 포함) · `오디오 파일로 새 트랙…`.
- **파일 드롭**: 트랙 행/추가 행 위에 오디오 파일을 끌면 액센트 12% 배경 + 2px 인셋 링(`.is-drop`).
- 레이어 소속 트랙은 칩 왼쪽에 4×34px 레이어 색 막대(`.track-row__layer`).
- 패드 모드(`1`~`0` 키)로 트랙을 즉시 재생하면 칩이 트랙 색으로 150ms 채워진다(`.track-row--hit`).
- AI 미리듣기 중인 트랙은 스텝 영역에 1px 점선 액센트 아웃라인 + 5% 틴트(`.track-row--preview`).

### 4.6 Knob Strip (툴바와 그리드 사이, 전체 폭)
`--surface-1` 카드, 높이 104px. 좌→우:
- **트랙 노브** `Volume`, `Pan`, `Pitch`(52px). `data-track-index`로 선택 트랙 색을 받아 아크·포인터가 그 색을 따른다. 선택 트랙은 그리드에서 이미 강조되므로 이름/칩은 표시하지 않는다.
- 세로 구분선.
- **타임라인 설정** 2행: (1) `Length` 필드(`분:초`) + `N bars` 메타 + `Loop` 스위치 / (2) 모드 세그멘트(Loop / Build-up / Variation / Both) + `Generate` 액센트 버튼 + 🎲 **리롤** 아이콘 버튼(`btn--icon btn--xs`, 주사위 글리프; Loop 모드나 1마디면 disabled) + 힌트 텍스트. Generate는 같은 시드를 재적용하고 🎲는 시드를 올려 다른 변주를 만든다.
- **진행 표시**(우단): `경과 / 전체 · bar N` 모노 텍스트 + 4px 액센트 진행 바.
- 파형은 각 트랙 행 라벨(§4.3)에 표시하며 클릭 시 미리듣기.

### 4.7 Knob
```
      ╭───╮
     ( -4.8 dB )   ← 값(--font-mono --fs-xs), 원 중앙
      ╰───╯
       Volume     ← 라벨(--font-sans --fs-sm --text-secondary)
```
- 크기 `--knob-size`. 트랙: 배경 원 없음, 270° 아크(`-135°`~`+135°`) 두께 3px `--surface-3`.
- 값 아크: `--track-color`(트랙 패널) 또는 `--accent`(글로벌). 양방향 파라미터(Pan, Pitch)는 12시 기준 좌/우로 채움.
- 상태: hover 아크 두께 4px / drag 중 값 텍스트 `--text-primary` weight 600 + 상단에 툴팁 없음(값이 이미 중앙) / disabled opacity 0.35.
- 인터랙션: 세로 드래그(100px = 전 범위), `Shift` 미세(×0.1), 휠, 더블클릭 → 기본값, 클릭 후 숫자 직접 입력.
- 접근성: `role="slider"`, `aria-valuemin/max/now/text`, `←→↑↓` 조정, `Home/End`.

### 4.8 Button 변형
| 변형 | 스타일 |
|---|---|
| Ghost | 투명, 1px `--border-strong`, hover `--surface-3` |
| Solid | `--surface-3`, hover `--surface-2` 밝기 +, active 눌림 |
| Accent | 배경 `--accent`, 텍스트 `--text-inverse`, hover 밝기 +6% |
| Icon | 28–32px 정방형, 투명, hover `--surface-3` |
| Danger | 텍스트 `--danger`, hover 배경 `rgba(255,92,122,0.12)` |

공통: `--radius-sm`, 높이 32px(툴바 28px), 포커스 `--focus-ring`. 시간이 걸리는 작업(Export, 샘플 로딩)은 버튼 내부에 진행률/스피너 + 상태 텍스트(`Rendering 42%`)를 표시하고 비활성화한다.

### 4.9 Dropdown / Context Menu
- 배경 `--surface-popup`, `--radius-md`, `--shadow-popup`, 패딩 `var(--space-2) 0`, 최소 폭 240px.
- 앵커 위 작은 삼각형 캐럿(Export 드롭다운 참고).
- 항목: 높이 44px, 패딩 `0 var(--space-4)`, 좌 아이콘 20px + 라벨 `--fs-md`, hover `--surface-3`. 서브메뉴 항목은 우측 `›`.
- 서브메뉴는 우측으로 펼침, 부모와 상단 정렬(참고 이미지 3).
- 열림 애니메이션: `opacity 0→1`, `translateY(-4px→0)`, `--dur-base`.
- 앵커는 요소(우측 하단에 매달림) 또는 포인터 좌표 `{x, y}`(우클릭 컨텍스트 메뉴, 화면 밖이면 반대쪽으로 뒤집음). 항목은 `disabled`(opacity 0.35) 가능, 우측 `meta`에 단축키(`Ctrl+C`)나 값(`100%`) 표기.

### 4.10 Tabs / Toggle / Field
- **Tabs**: 텍스트만, 활성 하단 2px `--accent` 없이 weight·색상으로만 구분(참고 이미지 방식).
- **Toggle(FX Enable)**: 36×20 필, Off `--surface-3`, On `--accent`.
- **Value Field**(Swing, BPM): `--surface-2`, `--radius-sm`, `--font-mono`, 우측 정렬, 세로 드래그·휠·직접 입력.

### 4.11 LayerBar (구현)
- 노브 스트립과 그리드 사이, 레이어가 하나 이상일 때만 표시(`grid-area: layers`). 높이 40px, `--surface-0`, `--radius-md`, 가로 스크롤.
- 좌측 `LAYERS` 모노 라벨. **레이어 칩**(30px 필, 트랙 색 10% 배경 + 35% 링): 8px 색 점 · 이름(클릭 = 첫 트랙 선택, 더블클릭 = 이름 변경) · 트랙 수(모노 muted) · `M`/`S` 22px 미니 버튼(항상 표시) · dB 숫자 필드(48px, 휠/입력) · `⋮`(이름 변경 / 색상 바꾸기(팔레트 순환) / 소속 트랙 모두 기본으로 / 삭제). Mute 레이어는 칩 opacity 0.5.
- 우측 `+ Layer` / `Flatten`(Ghost `btn--xs`). Flatten은 레이어 Mute·dB를 트랙에 굽고 레이어를 없앤다(Undo 한 단계).
- 그리드에서 레이어 소속 트랙은 칩 왼쪽에 4px 색 막대.

### 4.12 Drawer (우측 슬라이드 패널, 구현)
- 폭 `--drawer-w` 420px(≥1280) / 360px, `top: var(--topbar-h)`부터 화면 아래까지. `--surface-1`, 좌측 1px `--border-subtle`, 왼쪽 그림자.
- 헤더: 탭 리스트(`role=tablist`, 텍스트 + 개수 배지, 활성 탭 하단 2px `--accent`; 아이콘은 폭 절약을 위해 숨김) + 닫기 `✕`. 탭: `Track FX` / `Master FX` / `Presets` / `AI`.
- 열림: `translateX(100%→0)`, 닫힘: `translateX(0→100%)` 후 숨김(`.drawer--closing`), 모두 `--dur-slow --ease-out`. 도킹 폭에서는 앱의 `padding-right`·`max-width`가 같은 시간·이징으로 함께 움직여 콘텐츠가 튀지 않는다(`body.panel-ready .app`; 시작 시 자동 도킹과 폭 전환 접힘은 애니메이션·포커스 이동 없음). ≥1440에서는 도킹(앱이 줄어듦, 기본 열림 = Master FX 탭), 그 아래는 오버레이. 사용자가 열 때 활성 탭에 포커스, 닫힐 때(✕·Esc) 열었던 버튼으로 포커스 복귀. `Esc`는 오버레이면 어디서든 닫고, 도킹 상태에서는 포커스가 패널 안에 있을 때만 닫는다.
- **가장자리 탭 `.edge-tab`**: 드로어가 닫혀 있는 동안 화면 오른쪽 가장자리 세로 중앙에 고정(폭 24px = 앱 우측 여백 안, 그리드를 가리지 않음). 세로 쓰기 `Master FX` + 슬라이더 아이콘(액센트) + 마스터 체인 개수 배지, `--surface-1` 배경 + `--border-strong` 테두리(왼쪽 모서리만 `--radius-sm`). 클릭 = Master FX 탭으로 드로어 열기. 768px 미만에서는 숨김. 드로어 안에서는 전역 단축키 중 수식키 없는 것(Space·화살표 등)이 비활성.

### 4.13a FX 체인 에디터 (Track FX / Master FX 탭)
- 헤더: `Kick FX` / `Master FX` + 개수, 힌트(신호 위치). 툴바: `+ Add FX`(Accent, 카테고리 헤더가 있는 dense 메뉴) · `Presets` · 복사/붙여넣기 아이콘 · `A|B` 세그(우측) · 비우기 🗑.
- **신호 흐름 스트립**(`.fx-flow`, `--surface-0`, 모노 10px): `In → Delay → Reverb → Master`. 켜진 칩은 트랙 색 35% 링, 꺼진 칩은 취소선. 클릭하면 해당 카드로 스크롤.
- **FX 카드**(`.fx-card`, `--surface-0`, `--radius-md`, 카드 그림자): 헤더 `≡`(드래그 핸들, ↑↓ 키로도 이동) · 순번 · 이름(600) · On/Off 스위치 · `↺` 기본값 · `?` 설명 토글(액센트 좌측 바 박스에 설명 + 예시) · `✕` 제거. 본문은 노브 52px 줄바꿈 정렬. 바이패스 시 본문·이름 opacity 0.4. 드래그 중 카드 opacity 0.4, 삽입 위치에 2px 액센트 라인.
- 노브: 주파수·시간은 로그 스케일, dB·팬·세미톤은 바이폴라. 값 표기 `250 ms`, `6.00 kHz`, `-18.0 dB`, `4.0:1`, `÷4`, `+7 st`.
- **Presets 탭**: 적용 대상 세그(선택 트랙 / Master) + `현재 체인 저장` · 검색 필드 · 카테고리 칩(전체/Lo-fi/Club/Vintage/Dub/Space/Character/Clean/User) · 목록(`.lib-item`: 이름 + 대상, 체인 요약 `Compressor → Tone EQ → Limiter` + 태그). 사용자 프리셋은 `⋮`(이름 변경/삭제).

### 4.13 Dialog (`js/ui/dialog.js`, 네이티브 `<dialog>`)
- 폭 560px(`--sm` 400px, `--import` 640px), `--surface-1`, `--radius-lg`, `--shadow-popup`, 백드롭 `rgba(0,0,0,0.55)` + blur 2px. 열림 애니메이션은 메뉴와 동일.
- 헤더(제목 `--fs-lg` 600 + 닫기 ✕) / 본문(스크롤, 최대 `100vh - 220px`) / 푸터(버튼 우측 정렬, 첫 버튼은 좌측으로 분리 — "새 패턴", "취소"처럼 보조 동작).
- `Esc`·백드롭 클릭·✕로 닫힘. 열려 있는 동안 전역 단축키는 무시된다.
- 변형:
  - **Prompt**(`promptDialog`): 라벨 + 텍스트 입력, Enter = 확인. 저장 이름 입력에 사용.
  - **Confirm**(`confirmDialog`): 본문 텍스트 + 취소/확인(위험 동작은 `btn--danger`). 라이브러리 삭제에 사용.
  - **라이브러리**: `저장된 패턴 (n)` / `내장 프리셋` 섹션 헤더(모노 대문자 `--text-muted`). 항목(`.lib-item`)은 이름(600) + 메타(`120 BPM · 4/4 · 4 bars · 0:08 · 9/24 01:59`, 모노 `--fs-xs`), 현재 패턴은 좌측 3px `--accent` 바, hover 시 우측 🗑 노출. 비어 있으면 점선 박스 안내. 푸터: `새 패턴` / `JSON 가져오기…` / `다른 이름으로 저장`(Accent).
  - **JSON 가져오기**: 안내 문구 + 모노 textarea(10줄, 세로 리사이즈) + `파일 선택…` Ghost 버튼 + 상태 텍스트(오류는 `--danger`, 다이얼로그 안에 남고 닫히지 않음). 성공하면 닫히고 토스트(요약 + 경고 최대 3건).
  - **단축키 도움말**: 2열 표(`kbd` 칩: `--surface-2`, 하단 1px `--border-strong` 인셋, 모노 `--fs-xs`; 설명 `--text-secondary`).

---

### 4.14 Footer / 언어 메뉴 (구현)
- 앱 그리드 마지막 행(`grid-area: footer`, 최소 28px, 위 여백 8px). 좌: 크레딧 `Generated by HWANG, Powered by AI.`(`--fs-xs`, `--text-muted`, 한 줄 말줄임). 우: 🌐 언어 버튼(Ghost `btn--xs`, globe 아이콘 14px + 현재 언어의 자국어 이름 `English / 日本語 / 한국어`, `--text-secondary`).
- 버튼 클릭 → 표준 메뉴(§4.9)가 위로 펼쳐진다(뷰포트 하단이라 자동 반전). 항목은 자국어 이름 + 코드 메타(`EN/JA/KO`), 현재 언어에 ✓ 아이콘. 선택 즉시 `setLocale` → 새로고침 없이 전체 UI 재라벨링, `localStorage beatmix:locale`에 저장, `<html lang>` 갱신.
- 언어와 무관하게 영어로 두는 것: 툴바 툴 라벨(Play/Stop/Randomize/Clear/Export/Lock), 노브 라벨(Volume/Pan/Pitch), 필드 라벨(Sig/Grid/Swing/BPM/TAP/Length/Loop), 모드 세그(Loop/Build-up/Variation/Both), Generate, Save, Master FX/FX, Layers/+ Layer/Flatten, 드로어 탭 이름, 악기·샘플·프리셋·이펙트 이름, 파라미터 이름, Accent/Normal/Ghost.

## 5. FX 상세 화면 (참고 이미지 4)
"ALL FX →" 또는 `⋮ › Track FX` 진입 시 전체 뷰 전환(드로어보다 큰 화면). 참고 이미지의 카드 그리드 구조를 따른다.

### 5.1 레이아웃
```
← GO BACK            TRACK_NAME.WAV                   3/8 ◀ ▶
┌─ Waveform ───────────────────────────┐ ┌─ Utility ────────┐
│ [canvas + start/end 마커]             │ │ (Pitch) (Pan)    │
└──────────────────────────────────────┘ └──────────────────┘
┌─ Envelope ───┐ ┌─ EQ ─────────────┐ ┌─ ⇅ Drive: Transistor ─┐
│ (Att) (Rel)  │ │ (Low)(Mid)(Hi)   │ │ (Mix) (Gain) (Tone)   │
└──────────────┘ └──────────────────┘ └───────────────────────┘
┌─ ⇅ Filter: LP12 ─┐ ┌─ Flanger ────────┐ ┌─ Output ──────────────┐
│ (Cutoff) (Res)   │ │ (Time)(Fdbk)(Mix)│ │ (Reverb)(Delay)(Vol)  │
└──────────────────┘ └──────────────────┘ └───────────────────────┘
┌─ FX Chain (드래그 정렬) ──────────────────────────────────────────┐
│ [≡ Compressor ●] [≡ Delay ●] [≡ Reverb ○] [+ Add FX]              │
└──────────────────────────────────────────────────────────────────┘
```
- 3열 CSS Grid(`repeat(3, 1fr)`, gap `--space-4`). Waveform은 2열 span.
- 상단 고정 섹션(Waveform, Utility, Envelope, EQ, Output)은 항상 표시. 가운데 3개 카드(Drive, Filter, Flanger 등)는 체인의 첫 3개 이펙트를 보여주고, 나머지는 하단 FX Chain에서 선택 시 카드로 승격된다.

### 5.2 FX Card
- 배경 `--surface-1`, `--radius-md`, 패딩 `--space-4`, 최소 높이 120px.
- 헤더: 제목 `--fs-sm --text-primary` weight 500. 타입 선택 가능한 카드(Drive, Filter)는 앞에 `⇅` 아이콘 + `Drive: Transistor`처럼 `이름: 변형` 표기, 클릭 → 변형 드롭다운.
- 우측 상단: Enable 토글(4.10) + 초기화 `↺` 아이콘 버튼 + 도움말 `?`(툴팁: 필터 설명·예시).
- 본문: 노브 가로 나열(컴팩트 `--knob-size: 56px`), 가운데 정렬, gap `--space-5`.
- 바이패스 시 카드 내부 opacity 0.4, 헤더 유지.
- 노브 아크 색: 트랙 FX는 `--track-color`, Global FX는 `--accent`. (참고 이미지는 시안 단색이었으나 본 앱은 트랙 색 일관성을 우선한다.)

### 5.3 FX Chain 바
- 체인 항목 칩: `≡` 드래그 핸들 + 이름 + 상태 점(● On / ○ Off), `--surface-2`, `--radius-sm`, 높이 36px.
- 드래그 중: 칩 `--shadow-popup`, 삽입 위치에 2px `--accent` 세로 가이드.
- `+ Add FX` → 카테고리별 메뉴(Time / Modulation / Distortion / EQ / Dynamics / Pitch / Utility), 검색 입력 상단 배치.
- 신호 흐름 표시: 칩 사이 `→` 글리프(`--text-muted`).

### 5.4 Preset Browser (드로어 `Presets` 탭)
- 상단 검색 필드 + 카테고리 칩(Lo-fi, Club, Vintage, Dub, Clean, User).
- 목록 항목: 이름, 태그, hover 시 `Apply` / `A|B` / `⋮`. 현재 적용 프리셋은 좌측 `--accent` 바.
- A/B 비교: 헤더 우측 `A` `B` 토글 버튼(선택된 쪽 Accent).

---

## 6. AI 어시스트 패널 (드로어 `AI` 탭)

### 6.1 구조
```
┌ AI Assist ──────────────────────────── ✕ ┐
│ ① 프롬프트 만들기 ─ ② AI 채팅에 붙이기 ─ ③ 결과 붙이기 │  ← 스텝 인디케이터
├──────────────────────────────────────────┤
│ 모드  [전체] [파츠] [레이어] [변주] [FX]    │  ← 세그먼트 컨트롤
│ 분위기/장르  [ Lo-fi Hip-hop, chill ...  ] │
│ 대상 트랙    [☑Kick ☑Snare ☑Hihat ☐Tom]   │  (파츠 모드)
│ BPM 90 · 4/4 · 16 steps  (현재 값 자동)    │
│ ┌ 프롬프트 미리보기 (편집 가능) ─────────┐ │
│ │ You are a drum programmer...          │ │  monospace, 최대 높이 200px, 스크롤
│ └────────────────────────────────────────┘ │
│ [ ⎘ 프롬프트 복사 ]  (Accent, 전체 폭)      │
├──────────────────────────────────────────┤
│ 결과 붙여넣기                              │
│ ┌────────────────────────────────────────┐ │
│ │ (AI 응답 전체를 여기에 붙여넣으세요)     │ │  textarea, min 120px
│ └────────────────────────────────────────┘ │
│ ✓ 유효한 beatmix-ai v1 · 3 tracks · 16 steps│  ← 검증 결과 라인
│ ⚠ 'perc2' 트랙을 찾을 수 없어 건너뜁니다     │
│ [▷ 미리듣기]  적용: (●교체 ○레이어 ○빈 트랙) │
│ [ 적용 ]  (Accent)          [ 취소 ]        │
└──────────────────────────────────────────┘
```

### 6.2 상태 스타일
| 상태 | 표시 |
|---|---|
| 스텝 인디케이터 | 완료 `--accent` 점+선, 현재 `--text-primary`, 대기 `--text-muted` |
| 복사 완료 | 버튼 라벨 `복사됨 ✓` 1.5초 후 원복 |
| 검증 성공 | `--success` 체크 + 요약 |
| 검증 경고(부분 적용 가능) | `--warning`, 항목별 리스트 |
| 검증 실패 | `--danger`, 원인 + "AI에게 다시 요청" 힌트 문구 |
| 미리듣기 중 | 그리드에 임시 트랙이 점선 외곽(`1px dashed --accent`)으로 오버레이, 재생은 미리듣기 데이터로 |

### 6.3 프롬프트 템플릿 표시
- 템플릿 선택 드롭다운(장르 프리셋 / 사용자 저장). `저장` 아이콘으로 현재 편집본을 사용자 템플릿으로 저장.
- 미리보기는 `--surface-2`, `--font-mono --fs-xs`, 좌측 4px `--accent` 바.

---

## 7. 상태 & 피드백

### 7.1 Toast
- 우하단, `--surface-popup`, `--radius-md`, `--shadow-popup`, 320px, 3초 자동 소멸. 종류별 좌측 4px 바(`--success` / `--warning` / `--danger` / `--accent` 정보).
- 사용: 저장 완료, 가져오기 결과, 클립보드 복사, Undo 안내(`실행 취소` 액션 버튼 포함).

### 7.2 Empty / Loading
- 빈 패턴: 그리드 중앙 안내 `스텝을 클릭해 비트를 만들거나 ⇄ Randomize를 눌러보세요` (`--text-muted`).
- 샘플 로딩: 트랙 라벨 옆 12px 스피너, 셀은 opacity 0.5.
- 첫 진입 AudioContext 대기: 화면 중앙 `Click anywhere to enable audio` 오버레이(`rgba(0,0,0,0.6)`).

### 7.3 온보딩 (첫 방문 1회, 구현)
오디오 게이트를 지난 0.7초 뒤 3단계 코치마크(`.coach`, 260px, `--surface-popup`, 액센트 화살표, 대상에 액센트 아웃라인 `.coach-target`): ① 킥 트랙 5번째 패드 → ② Play → ③ 트랙 FX 버튼. 카드: 액센트 제목 · 본문 · 진행 점 3개 · `건너뛰기`(링크) · `다음/완료`(Accent). Esc로 종료. 완료는 `beatmix:onboarded`. 도움말 다이얼로그의 "시작 안내 다시 보기"로 재실행.

---

## 8. 접근성
- 모든 인터랙티브 요소 `:focus-visible` → `outline: 2px solid var(--focus-ring); outline-offset: 2px`.
- 스텝 셀: `role="gridcell"`, `aria-selected`, `aria-label="Kick, step 5, velocity 80%"`. 그리드는 `role="grid"`, 행 `role="row"`.
- 색 대비: 텍스트 `--text-secondary`/`--surface-1` ≥ 4.5:1 확보. 트랙 색은 상태 전달 시 아이콘·패턴을 병행(Mute = 라벨 취소선, Solo = `S` 반전).
- 재생 중 라이브 영역: `#liveBar`(`.sr-only`, `aria-live="polite"`)에 마디가 바뀔 때만 `마디 N`(스텝 단위 알림 금지).
- `prefers-reduced-motion`: 모든 transition 0ms, 트리거 스케일 애니메이션 제거.
- 키보드 전체 조작은 guide.md §2.9 단축키를 따른다. 텍스트 필드·셀렉트는 마우스 포커스 시 테두리, 키보드 포커스(`:focus-visible`) 시 `--focus-ring` 2px 아웃라인.
- 점검 도구 `tools/ux-audit.cjs`: 접근 가능한 이름(버튼/입력/슬라이더/탭), 40개 탭 정지의 포커스 링, 토큰 대비(본문 4.5:1 / 액센트·상태색 3:1), 24px 터치 타깃, reduced-motion, 6개 폭 × 드로어 열림/닫힘 레이아웃 넘침, 60마디 렌더 시간·fps. 2026-09-24 기준 FAIL 0, WARN 0.
- 언어: `<html lang>`은 현재 UI 언어(en/ja/ko)를 따르고, 접근 가능한 이름(aria-label/title)도 같은 사전에서 번역된다. 언어 이름은 항상 자국어로 표기한다.

---

## 9. 아이콘
- 스트로크 1.5px, 20px 그리드, 라운드 캡. `js/ui/icons.js`의 인라인 SVG(`icon(name)`), `currentColor`.
- 구현 목록: skipBack(⏮), globe(언어), play, stop, shuffle, x, export, import, lock/unlock, bars, copy, paste, more, reset, undo, redo, save, folder, file, plus, help, keyboard, sliders, grip(드래그 핸들), layers, sparkles(AI), clipboard, upload, link, music, trash, check, arrowUp/Down, waveform + 악기 글리프 17종(kick, snare, hihatClosed/Open, clap, tomLow/High, crash, ride, stick, shaker, tambourine, cowbell, clave, subkick, riser, zap).

---

## 10. CSS 아키텍처
- `tokens.css`: 위 토큰 전부를 `:root`에 정의. 트랙 색은 `[data-track-index="n"] { --track-color: var(--track-n) }`.
- `layout.css`: 앱 셸(TopBar/Toolbar/Grid/BottomPanel/Drawer)의 Grid/Flex.
- `components.css`: BEM 유사 네이밍 — `.step`, `.step--on`, `.step__fill`, `.knob`, `.knob__arc`, `.track-row`, `.track-row--selected`, `.menu`, `.menu__item`, `.fx-card`, `.fx-card--bypassed`, `.drawer`, `.toast`.
- 상태는 `data-*`/클래스 modifier로만 표현하고 인라인 스타일은 `--track-color`, 벨로시티 높이(`--vel`)처럼 값 전달용 CSS 변수에 한정한다.
