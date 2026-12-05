# BeatMix — Web App 개발 가이드

HTML, CSS, JavaScript(Vanilla)와 Web Audio API를 이용해 브라우저에서 동작하는 드럼 머신 / 스텝 시퀀서 web app을 개발한다.
빌드 도구 없이 정적 파일만으로 실행 가능해야 한다.

---

## 1. 목표 및 원칙
- 악기를 다루지 못하는 사용자도 클릭 몇 번으로 리듬을 만들 수 있어야 한다.
- 모든 조작은 즉시 소리와 화면에 반영된다(실시간 피드백).
- **동작하지 않는 UI는 두지 않는다**: 구현 전 기능의 자리표시용 버튼/탭을 만들지 않고, 기능이 들어오는 Phase에서 UI도 함께 추가한다.
- 사용자가 만든 결과물(패턴, 필터 설정, 프리셋)은 저장·불러오기·내보내기·가져오기가 가능하다.
- 외부 AI(Copilot, Gemini, Claude 등)는 **API 없이 복사·붙여넣기**로 연동한다. 앱은 어떤 네트워크 요청도 하지 않는다.
- 설계 참고 이미지는 `.vscode/references/`에 있으며, 이를 바탕으로 `design.md`를 먼저 작성한 뒤 구현한다.

---

## 2. 기능 요구사항

### 2.1 시퀀서 (핵심)
- 드럼 파츠별 트랙(Kick, Snare, Hi-hat Closed/Open, Clap, Tom Low/Mid/High, Crash, Ride 등)을 제공한다.
- 트랙 × 스텝 그리드를 클릭/드래그로 켜고 끈다.
- 스텝별 **벨로시티**(세기) 조절을 지원한다. (드래그 또는 휠)
- 트랙별 **Mute / Solo**, **볼륨**, **팬**을 제공한다.
- 트랙별 기능: 패턴 랜덤화, 트랙 초기화, 트랙 복제, 샘플 교체.
- **랜덤화는 악기 역할 기반**(`js/audio/randomizer.js`): 킥 스타일(four/rock/synco/halfTime), 하이햇 필(8분/16분/오프비트/스파스) 또는 라이드 모드, 스네어 백비트+고스트, 오픈햇 초크(다음 16분에 클로즈드), 프레이즈 시작 크래시, 스네어에 겹치는 클랩, 오프비트 스틱, 톰 컬러 히트 + 4마디마다 필인. 스타일은 패턴 전체에 하나로 유지되어 마디 간 일관성이 있다. 단일 트랙 랜덤화는 다른 트랙을 컨텍스트로 본다.
- 전체 기능: 재생/정지, 전체 초기화, 전체 랜덤화, 패턴 잠금(실수 방지).
- 재생 중 현재 스텝을 시각적으로 하이라이트한다.
- 선택 트랙의 샘플 파형을 표시한다.

### 2.2 템포 / 박자
- BPM: 40 ~ 240 (직접 입력 + 슬라이더 + 탭 템포).
- 박자(구현됨): 4/4, 3/4, 2/4, 5/4, 6/8, 7/8 — 툴바 `Sig` 선택. 변경 시 기존 노트는 같은 음악적 위치를 유지하고(`resampleSteps`), 사라지는 위치의 노트는 버려진다(Undo 가능).
- 스텝 해상도(구현됨): 한 스텝의 음길이 1/8 · 1/16 · 1/32 — 툴바 `Grid` 선택. 마디당 스텝 수 = 분자 × 해상도 / 분모(4/4@1/16 = 16, 6/8@1/16 = 12, 4/4@1/32 = 32). 비트 밴드 그룹은 `stepsPerBeat`(x/8 겹박자는 3단위 묶음). 마디 확장은 §2.5 타임라인.
- **스윙(Swing)** 0 ~ 100 %.
- 오디오 스케줄링은 `AudioContext.currentTime` 기반 look-ahead 스케줄러를 사용한다(`setInterval` 단독 사용 금지).

### 2.3 사운드
- **기본은 실시간 합성**: 기본 킷(Kick, Snare, Hi-hat Closed/Open, Clap, Stick, Tom Low/High, Crash)은 Web Audio 노드(오실레이터 주파수 스윅 + 필터링된 노이즈 + 지수 감쇠 엔벨로프)로 매 트리거 시가에 생성한다. 외부 파일·네트워크 의존이 없다.
- **샘플 지원(구현됨)**: `drum-assets/`의 WAV(sampleswap.org “Pearl Real Kit”)를 최초 사용자 제스처 후 `fetch → decodeAudioData`로 로드해 `engine.buffers`(경로 키)에 보관. 트랙에 샘플이 있으면 `BufferSourceNode`로 재생(`playbackRate`로 피치), 없거나 로드 실패·`useSynth` On이면 합성기로 폴백. Clap은 샘플이 없어 합성음.
- **샘플 교체/업로드(구현됨)**: 트랙 `⋮ → 샘플 교체…`에 내장 라이브러리(`SAMPLE_LIBRARY` 15개, 해당 악기용 샘플을 먼저 표시), 내 샘플(IndexedDB `beatmix-samples`, `user:<id>` 경로), `오디오 파일 불러오기…`, 샘플↔합성음 전환. 트랙 행에 오디오 파일을 **드래그 앤 드롭**하면 샘플이 바뀌고, 하단 `+ 트랙 추가` 행에 놓으면 새 트랙이 된다(파일명으로 악기 추정). 10 MB 제한, 디코딩 실패 시 오류 토스트. 사용자 샘플은 JSON에 경로만 남으므로 다른 브라우저에서는 합성음으로 폴백한다(경고 토스트).
- **트랙 추가(구현됨)**: 그리드 하단 `+ 트랙 추가` → 드럼 킷 10종 + **퍼커션/효과음 합성 7종**(Shaker, Tambourine, Cowbell, Clave, Sub Kick, Riser, Zap — `EXTRA_INSTRUMENTS`, `sampler.js` SYNTHS) + 오디오 파일. 새 트랙은 가장 덜 쓰인 색을 받는다(`pickColor`).
- **합성 기법 학습 자료**(개인 공부용): Sound On Sound “Synth Secrets” 연재(Gordon Reid, 베이스드럼·스네어·심벌 합성 편), Andy Farnell 《Designing Sound》(MIT Press, 드럼 챕터), MDN Web Audio API 가이드(Advanced techniques: creating sound, sequencing, timing), Chris Wilson “A Tale of Two Clocks”(look-ahead 스케줄러). 구현 방식 참고는 Roland TR-808/909 회로 분석 글들.
- **라이선스**: 감산 합성·노이즈+필터·주파수 스윅 같은 기법 자체는 공개된 일반 지식이고 관련 원초 특허는 만기되어 제약이 없다. 문제가 되는 것은 (1) 타인의 코드를 그대로 복사하는 것, (2) 샘플 파일의 라이선스, (3) 상품명에 “808” 같은 상표를 사용하는 것. 본 앱의 합성기 코드는 자체 작성물이다. 샘플(sampleswap.org Pearl Real Kit, 스틱 MP3)은 재배포 조건이 명확하지 않아 **공개 저장소에는 올리지 않는다**(`.gitignore`의 `drum-assets/*`, 안내는 `drum-assets/README.md`). 샘플이 없으면 전 트랙이 합성음으로 폴백한다.- **레퍼런스 기반 튜닝**: `node tools/analyze-audio.mjs <파일>`(ffmpeg 필요)로 녹음 파일의 엔벨로프 감쇠(-10/-20/-30/-40dB 도달 시간), 시간대별 대역 에너지, 스펙트럼 센트로이드, 서스테인 피크를 수치화하고, 같은 분석([tools/audio-analysis.mjs](../tools/audio-analysis.mjs))을 브라우저에서 합성 결과에 적용해 비교·조정한다. Crash는 `.vscode/references/sounds_crash.mp3`를 기준으로 맞췄다(블룸 100ms, 2.5–5kHz 중심, 8kHz 이상 억제).
### 2.4 기본 패턴 / 프리셋
- 장르별 기본 리듬 패턴 11개(구현됨, `PATTERNS`): Rock Basic, Hip-hop Boom Bap, House Four on the Floor, Techno Driver, Funk Sixteenths, Bossa Nova, Trap Rolls, Drum & Bass, Breakbeat, Reggaeton Dembow, Afrobeat. ◀ ▶와 라이브러리 다이얼로그에서 선택.
- 기본 패턴은 즉시 재생·수정 가능하며, 원본은 변경되지 않는다. 불러올 때 현재 타임라인 길이·박자·해상도는 유지된다(§2.5).

### 2.5 타임라인 (긴 길이 편집 / 어레인지)
패턴은 마디 단위로 이어지는 **하나의 타임라인**이다(`bars × stepsPerBar` 스텝). 기본 1마디, 길이를 늘리면 그리드가 가로로 확장된다.
- **길이 입력**: `분:초` 형식(1초~20분). 마디 수 = `round(길이 / 1마디 길이)`. 늘어나는 부분은 기존 패턴을 반복해서 채우고, 줄이면 뒤를 잘라낸다.
- **가로 스크롤 그리드**: 트랙 라벨/M·S(좌)와 액션(우) 열은 고정, 스텝 영역만 가로 스크롤(엑셀 틀 고정 방식). 스텝 간격은 고정 픽셀(`--step-pitch`)이라 **시간 → x가 선형**이다.
- **룰러**: 그리드 상단 고정, 두 줄 구조. **위 절반 = 시간**: 1초 라벨(`0:01`, 간격이 좁으면 2/5/10초 단위로 희석)과 1초 눈금, 줌이 허용하면 0.5초·0.1초 보조 눈금(액센트 색, CSS 그라데이션). **아래 절반 = 음악**: 마디 번호·마디 눈금(18px), 박자 라벨(`1.2`, `1.3`…, 박 폭이 44px 이상일 때)·박자 눈금(8px), 스텝 눈금(3px). 시간 0은 스텝 0 셀의 **왼쪽 가장자리**라 120 BPM에서 2초 눈금이 2마디 선과 정확히 겹친다.
  - **클릭 = 일시정지 + 재생 위치 이동**: 재생 중이면 멈추고, 클릭한 스텝이 **재생 위치 마커**(`state.playFrom`)가 된다. Play(Space)는 마커부터 재생하고, Stop은 마커로 되돌아온다(같은 지점을 반복해서 들을 수 있음). ⏮ 툴바 버튼 / `Home`은 마커를 1번 마디로(재생 중이면 처음부터 다시).
  - **드래그 = 가로 스크롤**: 룰러를 잡고 끌면 타임라인이 따라 움직인다(4px 이상 움직이면 드래그로 판정, 클릭 seek 없음, `grabbing` 커서).
- **플레이헤드**: 세로 액센트 라인 + 현재 스텝 하이라이트. 재생 중 플레이헤드가 보이는 영역을 벗어나면 **페이지 단위로 자동 스크롤**(영상 편집기 방식, 사용자가 스크롤 중이면 방해하지 않음). 정지 중에는 같은 선이 재생 위치 마커로 남는다(55% 불투명, 글로우 없음, 패드 링 없음). 진행 표시(`0:04 / 0:16 · 3마디`)도 마커를 따른다.
- **Loop 스위치**: On이면 끝에서 처음으로 되돌아 반복, Off면 끝에서 자동 정지(영상 싱크용).
- **Generate(어레인지 생성)**: 1번 마디를 기준으로 선택 모드에 따라 전체 타임라인을 채운다. 결과는 일반 스텝이므로 이후 자유롭게 편집 가능(Undo 한 단계).
  - `Loop`: 1번 마디 반복.
  - `Build-up`: 진입 순서 3종(록: Kick→HH→Snare…, DJ: HH→Kick→Snare…, 퍼커션: Stick→HH→Tom…) 중 하나로 트랙이 **프레이즈마다** 들어온다(절반 확률로 마지막 트랙을 드롭까지 남겨둠). 빌드 구간은 전체의 40–60%(프레이즈 단위). 벨로시티 0.6→0.95, 초반은 오프비트 16분 삭제, 하이햇은 4분→8분→원래 패턴. 드롭 직전 마디에 큰/중간 필(롤 등) → 드롭 마디에 크래시. 마지막 마디는 엔딩 히트(킥+스네어+크래시, 30%는 8스텝 뒤 2타), 그 앞 마디에 큰 필.
  - `Variation`: 8마디(짧으면 4마디) **섹션**으로 나눠 A(원본) / A′(가벼운 변형: 하이햇 오픈·오프비트·8분, 킥 픽업·and-of-3·킥 8 제거, 고스트·클랩 더블·크로스스틱) / B(들어올림: 16분·라이드·오픈햇, 킥 a-of-2·포온더플로어, 고스트) / 브레이크(중간 이후 1프레이즈: 킥 드롭·햇만·킥+스네어만·하프타임)를 배치한다. 같은 타입이 연속되지 않게 가중 선택. 섹션 시작에 크래시(프레이즈 시작은 50%), 프레이즈 끝마다 필(프레이즈 끝 = 작은 필 75%, 섹션 끝 = 중간/큰 필 90%, 브레이크 끝 = 스톱 필), 필이 없으면 40% 확률로 오픈햇 픽업. 고스트 노트는 섹션별 밀도(최대 3개/마디, 0.28–0.42).
  - `Both`: 빌드업 뒤 그루브 구간에 섹션 변주, 엔딩까지.
  - **필 어휘 19종**(`FILLS`): 1박(snare4, snare3, flam, kicksnare, snare2tom2, tomwalk, openhat, hatroll) / 2박(ramp8, buildroll, breakbeat, gallop, tomcascade) / 한 마디(roll16, halfroll, kickroll, tomtour) / 스톱(stop, stops). 톰이 없으면 스네어로 대체(`putAny`), 같은 필이 연달아 나오지 않는다. 2박 이상 필은 하이햇을 끊는다.
  - 하이햇 변형은 원본에 하이햇(또는 라이드)이 있을 때만, 킥/스네어 변형은 해당 트랙에 노트가 있을 때만 적용해 원본 그루브의 성격을 유지한다.
- 어레인지는 **모드 + 마디 수 + `song.seed`로 시드된 결정적 함수**(`planArrangement` → 마디별 지시 → `arrangeBar(base, plan, bar)`). Generate는 현재 시드를 재적용하고, 🎲 버튼은 시드를 +1 해 다른 변주를 만든다(토스트에 `변주 #n`). 시드는 패턴과 함께 저장된다.
- 프리셋(◀ ▶, 라이브러리)이나 새 패턴을 불러올 때 **타임라인 길이(초)·박자·해상도는 유지**된다: 프리셋의 1마디를 현재 그리드로 리샘플한 뒤 전체 길이에 타일링(프리셋 BPM에 맞춰 마디 수를 다시 계산). 저장된 패턴은 자기 길이를 복원한다.
- 성능: 2분/120BPM = 60마디 = 960스텝 × 9트랙 ≈ 8,600 패드 DOM. 그 이상 길어지면 가상 스크롤 도입을 검토한다.

### 2.6 저장 / 불러오기 / 내보내기
- **자동 저장(구현됨)**: 문서 상태가 바뀔 때마다 400ms 디바운스로 `localStorage['beatmix:autosave']`에 저장(문서 + locked/dirty/선택 트랙/savedId). 재접속 시 복원하고 토스트로 알린다. 복원 직후 히스토리는 비운다.
- **이름 저장(구현됨)**: `Save`(Ctrl+S)는 현재 패턴이 라이브러리 항목(`savedId`)이면 덮어쓰고, 아니면 이름을 물어 새 항목으로 저장(Ctrl+Shift+S = 다른 이름으로). 라이브러리 다이얼로그(📁 버튼)에서 저장 목록(불러오기·삭제)·내장 프리셋·새 패턴·JSON 가져오기. ◀ ▶는 내장 프리셋 → 저장 패턴 순으로 순환. 저장소 키 `beatmix:library`, 용량 초과는 토스트로 알린다.
- **JSON 내보내기/가져오기(구현됨)**: `Export ▾ → JSON 파일 / 클립보드 복사`, 라이브러리 `JSON 가져오기…`(붙여넣기 또는 파일). 포맷은 §5.3(`format: "beatmix"`, `version: 1`). 가져오기는 ```json 펜스/바깥 중괄호 추출 → `JSON.parse` → 스키마 검증·정규화(`storage.deserialize`: 범위 클램프, 모르는 트랙 id는 기본 킷으로 보완, 스텝 수 불일치는 타일링/절단 + 경고). 오류는 다이얼로그 안에, 경고는 토스트로. 필터 체인은 Phase 3에서 포맷에 추가.
- **공유(구현됨)**: `Export ▾ → 공유 링크 복사`가 패턴 JSON을 `deflate-raw`(CompressionStream)로 압축해 base64url로 `#p=z…`에 싣는다(미지원 브라우저는 `#p=r…` 원문). 링크를 열면 자동 저장보다 우선해 패턴을 열고(미저장 상태, `savedId` 없음) 해시를 지운다. 8,000자를 넘으면 경고 토스트.
- **오디오 내보내기**
  - **WAV(구현됨)**: `OfflineAudioContext`로 타임라인 전체를 렌더(1마디뿐이면 4회 반복) → 16-bit PCM 스테레오 44.1kHz. 트랙/마스터 FX 체인을 같은 그래프로 적용하고 딜레이·리버브 꼬리만큼 여유(`tailSeconds`)를 둔다. 렌더 진행률을 `OfflineAudioContext.suspend()`로 10% 단위 측정해 **Export 버튼 위에 표시**한다.
  - **MP3(구현됨)**: `vendor/lamejs/lame.min.js`(lamejs 1.2.1, LGPL — 수정 없이 별도 스크립트로 링크, `NOTICE.txt`)를 MP3를 고를 때만 로드해 192 kbps로 인코딩(`js/audio/mp3.js`, 1152프레임 블록마다 진행률 갱신 `MP3 42%`).

### 2.7 편집 보조
- **Undo / Redo(구현됨)**: 스토어가 문서 키(`patternName, bpm, swing, timeSignature, resolution, stepsPerBar, bars, song, tracks`)의 변경을 스냅샷으로 100단계 보관. 노브 드래그·BPM 드래그·페인팅 스트로크·벨로시티 드래그처럼 연속되는 편집은 `merge` 태그로 한 단계로 병합(같은 태그, 1.5초 이내). 재생/잠금/선택 등 UI 상태는 히스토리 대상이 아니다. 툴바 ↶ ↷ 버튼 + Ctrl+Z / Ctrl+Shift+Z(Ctrl+Y).
- 트랙 **복사 · 붙여넣기(구현됨)**: 선택 트랙의 스텝 패턴을 메모리 클립보드에 복사(시스템 클립보드에도 `beatmix-track` JSON으로 미러링해 탭 간 붙여넣기 가능). 붙여넣기는 대상 트랙의 스텝만 교체(길이가 다르면 타일링/절단). 트랙 복제(⎘ 버튼, Ctrl+D)는 고유 id(`snare-2`)로 바로 아래에 삽입. 패턴 전체 복사는 `Export ▾ → JSON 클립보드 복사` + `JSON 가져오기`.
- 필터 설정 복사 · 붙여넣기 — Phase 3.
- 설정 초기화: 패턴(`Clear`, 선택 트랙 `Delete`), 전체(라이브러리 `새 패턴`) 구현. 필터 초기화는 Phase 3.

### 2.8 AI 어시스트 (프롬프트 복사 → 결과 붙여넣기) — 구현됨
AI 채팅(Copilot, Gemini, Claude 등)을 **API 연동 없이** 활용한다. 앱은 프롬프트를 생성해 주고, 사용자가 AI 채팅에 붙여넣어 얻은 결과(JSON)를 다시 앱에 붙여넣으면 적용된다.

구현: 드로어 `AI` 탭(`js/ui/aiPanel.js`, `Ctrl+Shift+P` / `Ctrl+Shift+V`). `js/ai/promptBuilder.js`(컨텍스트·현재 패턴 x.oX 표기·모드별 지시·스키마·규칙을 담은 영어 프롬프트), `js/ai/responseParser.js`(`extractJson` → 검증·정규화 → `applyAiResult`), `js/data/promptTemplates.js`(장르 템플릿 12개 + 모드 지시문). 사용자 템플릿은 `beatmix:promptTemplates`(분위기 + 추가 지시). 미리듣기는 결과를 히스토리 없이 임시 적용(점선 트랙, 잠금, 자동 저장 제외)하고 정지하면 스냅샷으로 복원, 적용은 Undo 한 단계. 알 수 없는 트랙 id는 악기 이름으로 해석해 새 트랙(`new:`)으로 추가하고, 스텝 수가 다르면 반복/절단 후 경고한다. 레이어 모드는 기존 트랙을 건드리지 않고 새 레이어에 복제본을 만든다.

#### 워크플로
1. **요청 작성**: 장르/분위기(예: "차분한 Lo-fi Hip-hop"), BPM, 박자, 스텝 수, 대상 트랙(전체 또는 일부), 생성 모드를 선택한다.
2. **프롬프트 생성 & 복사**: 앱이 현재 상태(템포, 트랙 목록, 기존 패턴)와 출력 스키마를 포함한 프롬프트를 만들어 클립보드에 복사한다.
3. **AI 채팅에 붙여넣기**: 사용자가 AI 채팅에 붙여넣고 결과를 받는다.
4. **결과 붙여넣기**: 앱의 입력창에 결과를 붙여넣으면 JSON을 추출·검증하고 **미리듣기**를 제공한다.
5. **적용**: 적용 방식(교체 / 레이어 추가 / 빈 트랙만 채움)을 선택해 반영한다. Undo로 되돌릴 수 있다.

#### 생성 모드
- **전체 비트 생성**: 모든 트랙의 기본 비트를 한 번에 생성.
- **파츠 생성**: 선택 트랙(예: Hi-hat만)의 패턴만 생성. 나머지 트랙은 컨텍스트로 프롬프트에 포함해 어울리는 패턴을 유도한다.
- **레이어 추가**: 기존 패턴을 유지한 채 새 트랙(퍼커션, 효과음 등)을 추가로 쌓는다.
- **변주(Variation)**: 현재 패턴을 기반으로 필인/브레이크/변주 마디를 생성한다.
- **FX 추천**: 분위기에 맞는 트랙/마스터 필터 체인 설정을 생성한다.

#### 레이어 시스템
- 생성 결과는 **레이어**(트랙 묶음)로 관리되며, 레이어별 이름·색상·Mute·Solo·볼륨을 갖는다.
- 여러 레이어를 동시에 재생하며 켜고 끄는 방식으로 조합한다(예: `Base Beat` + `Percussion Layer` + `FX Layer`).
- 레이어는 병합(Flatten)하여 일반 트랙으로 변환할 수 있다.
- 레이어는 패턴 JSON에 함께 저장된다.

#### 프롬프트 생성 규칙
- 출력은 **JSON 코드 블록 하나만** 반환하도록 명시하고, 스키마(§5.3의 AI 교환 포맷)를 프롬프트 안에 포함한다.
- 트랙 ID 목록, 스텝 수, 벨로시티 범위(0~1), 허용 필터 타입 목록을 명시해 파싱 실패를 줄인다.
- 사용자가 프롬프트를 수정할 수 있는 편집 가능 미리보기를 제공한다.
- 프롬프트 템플릿(장르별/모드별)을 앱에 내장하고, 사용자 커스텀 템플릿을 저장할 수 있다.

#### 결과 파싱 및 검증
- 응답 텍스트에서 ` ```json ... ``` ` 블록 또는 첫 `{` ~ 마지막 `}`를 추출한다.
- 스키마 검증: 필수 필드, 트랙 ID 존재 여부, 스텝 길이, 값 범위. 오류는 항목별로 사용자에게 표시한다.
- 부분 오류(예: 알 수 없는 트랙 ID)는 해당 항목만 건너뛰고 나머지는 적용할 수 있게 한다.
- 스텝 수가 다르면 반복/절단으로 맞추되, 사용자에게 알린다.
- 붙여넣은 데이터는 코드로 실행하지 않고 데이터로만 취급한다(`JSON.parse`만 사용, `eval` 금지).

### 2.9 키보드 단축키
구현: `js/ui/shortcuts.js`. 입력 필드·셀렉트·노브에 포커스가 있거나 다이얼로그가 열려 있으면 무시한다. `?`와 상단 ⌨ 버튼이 같은 도움말 다이얼로그를 연다(목록은 `SHORTCUTS` 상수 하나에서 관리).

| 키 | 동작 | 상태 |
|---|---|---|
| `Space` | 재생 / 정지 (정지하면 재생 위치 마커로 복귀) | ✅ |
| `Home` | 재생 위치 마커를 처음으로 (재생 중이면 처음부터 다시) | ✅ |
| `Ctrl+Z` / `Ctrl+Shift+Z` (`Ctrl+Y`) | 실행 취소 / 다시 실행 | ✅ |
| `Ctrl+S` / `Ctrl+Shift+S` | 저장 / 다른 이름으로 저장 | ✅ |
| `Ctrl+C` / `Ctrl+V` | 선택 트랙 패턴 복사 / 붙여넣기 | ✅ |
| `Ctrl+D` | 선택 트랙 복제 | ✅ |
| `↑` / `↓` | 트랙 선택 이동 | ✅ |
| `←` / `→` (`Shift`: 한 마디) | 스텝 커서 이동(커서는 포커스 링으로 표시, 필요 시 자동 스크롤) | ✅ |
| `Enter` | 커서 스텝 토글 | ✅ |
| `M` / `S` | 선택 트랙 Mute / Solo | ✅ |
| `Delete` / `Backspace` | 선택 트랙 초기화 | ✅ |
| `=` / `-` (`Shift`: ±10) | BPM ±1 | ✅ |
| `1`~`9`, `0` | 해당 순서 트랙 즉시 재생(패드 모드, 칩이 깜빡임) | ✅ |
| `?` | 단축키 도움말 | ✅ |
| `Ctrl+Shift+P` | AI 프롬프트 생성 패널 열기 | Phase 5 |
| `Ctrl+Shift+V` | AI 결과 붙여넣기 패널 열기 | Phase 5 |
| 룰러 클릭 / 드래그 | 일시정지 + 재생 위치 이동 / 타임라인 스크롤 | ✅ |

`Esc`는 메뉴 → 다이얼로그 → 드로어 순으로 **하나만** 닫는다(메뉴의 Esc는 전파를 멈춰 드로어가 같이 닫히지 않는다). 드로어가 화면 옆에 도킹된 상태(≥1440px)에서는 포커스가 패널 안에 있을 때만 `Esc`로 닫힌다.

**오른쪽 패널(Master FX 상시 노출)**: 1440px 이상에서는 드로어가 Master FX 탭으로 기본 열려 앱 오른쪽에 도킹된다. 그보다 좁으면 오른쪽 가장자리의 `Master FX` 세로 탭으로 접히고, 누르면 오버레이로 열린다. 넓은 화면에서 사용자가 닫거나 연 선택은 `localStorage beatmix:panel`(`open`/`closed`)에 저장된다. 구현: `js/ui/drawer.js`(`initDock`, `isDocked`, `matchMedia` 전환), `#edgeTab`.

### 2.10 UI 언어 (영어 / 일본어 / 한국어) — 구현됨
- 모든 UI 문자열(툴팁, 메뉴, 다이얼로그, 토스트, 패널, 도움말, 온보딩, FX 설명, 검증 경고, 라이브 리전)은 `js/i18n/{en,ja,ko}.js` 사전에서 `t(key, params)` / `tn(key, n)`(복수형)로 가져온다. 툴바·노브·모드 버튼의 짧은 제품 라벨(Play, Randomize, Volume, Loop, Master FX…)과 악기·프리셋·이펙트 이름은 모든 언어에서 영어로 둔다.
- 기본 언어는 저장된 선택(`localStorage beatmix:locale`) → 없으면 브라우저 언어(`ko*`→한국어, `ja*`→일본어, 그 외 영어). 화면 하단 **푸터의 🌐 언어 버튼**(메뉴: English / 日本語 / 한국어)으로 바꾸면 **새로고침 없이** 즉시 반영되고 저장된다. 문서·Undo 히스토리·드로어 상태는 유지된다. `<html lang>`도 함께 바뀐다.
- 정적 HTML은 `data-i18n` / `data-i18n-title` / `data-i18n-aria` / `data-i18n-placeholder` 속성으로, DOM을 한 번만 만드는 모듈은 `relabel()`(transport / controls / sequencer / layers / fxPanel / aiPanel)로 다시 라벨링한다. 768px 미만 안내문은 `.app[data-too-small]` 속성을 CSS `attr()`로 읽는다.
- 푸터 왼쪽에는 크레딧 `Generated by HWANG, Powered by AI.`(고정 영어)를 둔다.
- 검증: `node tools/i18n-check.cjs`(코드에서 쓰는 키 ↔ 세 사전의 키 집합·플레이스홀더 일치, 미사용 키), `tools/browser-check-i18n.cjs`(브라우저 언어 감지, 실시간 전환, 새로고침 후 유지, 모든 화면(드로어 4탭·메뉴·다이얼로그·온보딩)에서 영어/일본어 UI에 한글이 남지 않는지 스캔).

---

## 3. 필터(이펙트) 시스템 — 구현됨 (Phase 3/4)

구현 요약: `js/audio/fx/base.js`(공통 래퍼: `input → dry/wet → output`, 바이패스와 Mix는 등파워 크로스페이드라 재패치 없이 클릭 없음), `defs.js`(21종 정의·파라미터 범위·설명·예시), `index.js`(레지스트리, `createChain`, `loadWorklets`, `normalizeChain`), `worklets/`(Bitcrusher, Gate/Expander, De-esser, Pitch Shift). 체인은 상태에 `[{ id, type, enabled, params }]`로 저장되고 엔진 `syncFx`가 JSON 비교 후 `chain.sync`(id로 인스턴스 재사용, 파라미터는 `setTargetAtTime`). 오프라인 렌더도 같은 체인. UI는 드로어 Track FX / Master FX / Presets 탭(§4.1 참고, design.md §4.12–4.14). Worklet 4종은 localhost/HTTPS에서만 동작하며 로드 전에는 통과(pass-through)로 대체된다.

### 3.1 공통 요구사항 (모든 필터에 적용)
아래 항목은 모든 필터에 공통이므로 개별 필터 항목에서는 반복하지 않는다.
- **On/Off** 바이패스 토글.
- 파라미터는 슬라이더/노브로 조절하며 값이 즉시 소리에 반영된다(실시간 미리듣기).
- 적용 상태(On/Off, 파라미터 값)를 시각적으로 표시한다.
- 설정은 패턴과 함께 저장·불러오기·내보내기·가져오기 된다.
- 각 필터에 짧은 설명과 사용 예시(툴팁 또는 도움말 패널)를 제공한다.
- **Dry/Wet(Mix)** 파라미터를 제공한다(해당되는 필터에 한함).
- 파라미터 초기화(기본값 복원) 버튼을 제공한다.

### 3.2 적용 범위
- **트랙 필터**: 트랙별 개별 체인.
- **마스터(Global) 필터**: 전체 출력에 적용되는 체인.
- 신호 흐름: `Sample → Track Gain/Pan → Track FX Chain → Master FX Chain → Limiter → Destination`

### 3.3 필터 체인
- 여러 필터를 순차적으로 연결하며, **드래그 앤 드롭**으로 순서를 변경한다.
- 체인 내 개별 필터 추가/삭제/바이패스가 가능하다.
- 체인 전체를 저장·불러오기·복사·붙여넣기 할 수 있다.
- 체인의 신호 흐름을 시각적으로(블록 다이어그램 형태) 보여준다.

### 3.4 프리셋
- 미리 정의된 필터 체인 프리셋 제공(예: Lo-fi, Club, Vintage, Dub, Clean).
- 사용자 프리셋 저장/이름 변경/삭제.
- 프리셋 목록에서 검색 및 카테고리 필터링.
- A/B 비교: 두 설정을 전환하며 차이를 즉시 들어본다.

### 3.5 필터 목록 및 파라미터

#### 시간 계열 (Time-based)
| 필터 | 설명 | 주요 파라미터 | Web Audio 구현 |
|---|---|---|---|
| **Delay (에코)** | 소리가 일정 간격으로 반복 | Time(ms 또는 박자 동기), Feedback, Mix | `DelayNode` + `GainNode` 피드백 루프 |
| **Reverb** | 공간의 잔향 | Decay, Pre-delay, Damping, Mix | `ConvolverNode` (IR 생성) |

#### 모듈레이션 계열 (Modulation)
| 필터 | 설명 | 주요 파라미터 | Web Audio 구현 |
|---|---|---|---|
| **Chorus** | 소리를 두껍고 풍성하게 | Rate, Depth, Mix | `DelayNode` + LFO(`OscillatorNode`) |
| **Flanger** | 제트기 소리 같은 스윕 | Rate, Depth, Feedback, Mix | 짧은 `DelayNode` + LFO + 피드백 |
| **Phaser** | 위상 변조로 회전하는 느낌 | Rate, Depth, Stages, Mix | `BiquadFilterNode(allpass)` 다단 + LFO |
| **Tremolo** | 볼륨의 주기적 흔들림 | Rate, Depth | `GainNode` + LFO |
| **Auto-Wah** | 주파수가 움직이는 "와우" 소리 | Rate, Depth, Q, Base Freq | `BiquadFilterNode(bandpass)` + LFO 또는 엔벨로프 팔로워 |

#### 왜곡 계열 (Distortion)
| 필터 | 설명 | 주요 파라미터 | Web Audio 구현 |
|---|---|---|---|
| **Distortion** | 강렬하고 거친 음색 | Drive, Tone, Mix | `WaveShaperNode` + `BiquadFilterNode(lowpass)` |
| **Bitcrusher** | 로파이/레트로 음색 | Bit Depth, Sample Rate Reduction | `AudioWorkletNode` |

#### 주파수 계열 (EQ / Filter)
| 필터 | 설명 | 주요 파라미터 | Web Audio 구현 |
|---|---|---|---|
| **Low-pass** | 고음 제거 | Cutoff, Q | `BiquadFilterNode(lowpass)` |
| **High-pass** | 저음 제거 | Cutoff, Q | `BiquadFilterNode(highpass)` |
| **Band-pass** | 특정 대역만 통과 | Center Freq, Q | `BiquadFilterNode(bandpass)` |
| **Band-stop (Notch)** | 특정 대역 제거 | Center Freq, Q | `BiquadFilterNode(notch)` |
| **Tone (3-Band EQ)** | Low/Mid/High 음색 조정 | Low, Mid, High Gain | `BiquadFilterNode(lowshelf/peaking/highshelf)` |

#### 다이내믹스 계열 (Dynamics)
| 필터 | 설명 | 주요 파라미터 | Web Audio 구현 |
|---|---|---|---|
| **Compressor** | 큰 소리를 눌러 다이내믹스 정리 | Threshold, Ratio, Attack, Release, Knee, Makeup | `DynamicsCompressorNode` |
| **Limiter** | 최대 출력 제한 | Threshold, Release | `DynamicsCompressorNode` (Ratio 20:1, Knee 0) |
| **Gate / Expander** | 임계값 아래 소리 감쇠(Ratio ∞ = Gate, 유한 = Expander) | Threshold, Ratio, Attack, Release, Range | `AudioWorkletNode` |
| **De-esser** | 특정 고역대의 과도한 성분 억제 | Freq, Threshold, Range | 사이드체인 `BiquadFilterNode` + 다이내믹 감쇠 |

> 게이트 / 노이즈 게이트 / 익스팬더 / 익스팬더-게이트는 동작 원리가 동일하므로 **Gate / Expander** 하나로 통합하고 Ratio 파라미터로 구분한다.

#### 피치 계열 (Pitch)
| 필터 | 설명 | 주요 파라미터 | Web Audio 구현 |
|---|---|---|---|
| **Pitch Shift** | 음정 변경 | Semitones(-24 ~ +24), Fine(cents), Mix | 트랙 단위: `playbackRate` 조정 / 이펙트 단위: `AudioWorkletNode`(granular) |

> 피치 / 피치 시프터는 동일 기능이므로 **Pitch Shift** 하나로 통합한다.

#### 유틸리티 (Utility)
| 필터 | 설명 | 주요 파라미터 | Web Audio 구현 |
|---|---|---|---|
| **Volume** | 음량 조절 | Gain(dB) | `GainNode` |
| **Pan** | 스테레오 좌우 위치 | Pan(-1 ~ +1) | `StereoPannerNode` |

---

## 4. UX / UI

### 4.1 레이아웃 (참고 이미지 기준)
- **상단 바**: 로고, 패턴 이름/이전·다음 패턴, 저장 상태(`*` 미저장 표시), Global FX 버튼, 마스터 레벨 미터.
- **툴바**: Pads / Sequencer 탭, 재생·정지, Randomize, Clear, Export, Lock, Swing, BPM.
- **시퀀서 그리드**: 좌측 트랙 이름 + M/S 버튼, 중앙 스텝 그리드(4스텝 단위 그룹 구분), 우측 트랙 액션 아이콘.
- **하단 패널**: 선택 트랙의 파형 + 노브(Volume, Pitch, Gain, Mix, Reverb, Delay) + "All FX" 확장 버튼.
- **FX 패널(드로어/모달)**: 필터 체인 편집, 프리셋 브라우저.
- **AI 어시스트 패널(드로어)**: 2단 구성 — 좌측 "프롬프트 만들기"(옵션 폼 + 프롬프트 미리보기 + 복사 버튼), 우측 "결과 붙여넣기"(텍스트 영역 + 검증 결과 + 미리듣기 + 적용 방식 선택 + 적용 버튼). 진행 단계(1 복사 → 2 AI 채팅 → 3 붙여넣기)를 스텝 인디케이터로 표시한다.
- **레이어 바**: 시퀀서 상단 또는 좌측에 레이어 칩 목록(이름, 색상, On/Off, Solo), 레이어 추가/병합 버튼.

### 4.2 시각 원칙
- 다크 테마, 트랙별 고유 색상(스텝 On 상태와 파형 색상에 동일 적용).
- 스텝 벨로시티는 막대 높이 또는 명도로 표현한다.
- 재생 중 플레이헤드가 현재 스텝을 하이라이트한다.
- 노브는 값과 단위를 함께 표시한다(예: `-4.8 dB`, `55.5 %`).
- 상세 디자인 토큰(색상, 타이포, 간격, 컴포넌트)은 `design.md`에 정의한다.

### 4.3 인터랙션
- 그리드 드래그로 여러 스텝 연속 토글(페인팅).
- 노브: 드래그(세로), 휠, 더블클릭으로 기본값, `Shift`로 미세 조정.
- 필터 체인: 드래그 앤 드롭 정렬, 카드 클릭으로 파라미터 펼치기.
- 시간이 걸리는 작업(오디오 내보내기, 샘플 로딩)은 해당 버튼 위에 진행 상태를 표시한다.
- 첫 진입 시 짧은 온보딩(클릭 → 재생 → FX 추가 3단계).

### 4.4 접근성 / 반응형
- 모든 컨트롤은 키보드로 조작 가능하고 `aria-label`을 갖는다.
- 색상 외 형태/텍스트로도 상태를 구분한다(색각 이상 대응).
- `prefers-reduced-motion` 존중.
- 최소 1024px 폭 데스크톱 우선, 태블릿에서는 그리드 가로 스크롤 허용.

---

## 5. 기술 설계

### 5.1 기술 스택
- HTML5, CSS3(Custom Properties, Grid/Flex), ES Modules JavaScript.
- Web Audio API(`AudioContext`, `AudioWorklet`), `localStorage`, File API, `OfflineAudioContext`.
- 외부 프레임워크·빌드 도구 미사용. 정적 서버(예: VS Code Live Server)로 실행.

### 5.2 프로젝트 구조(안)
```
BeatMix/
├── index.html
├── css/
│   ├── tokens.css        # 디자인 토큰
│   ├── layout.css
│   └── components.css
├── js/
│   ├── main.js           # 부트스트랩
│   ├── audio/
│   │   ├── engine.js     # AudioContext, 스케줄러, 트랙/마스터 FX 체인 동기화
│   │   ├── sampler.js    # 샘플 재생 + 합성기 17종(킷 10 + 퍼커션/FX 7)
│   │   ├── mp3.js        # lamejs 지연 로드 + MP3 인코딩
│   │   ├── fx/           # base.js(공통 래퍼) · defs.js(21종) · index.js(레지스트리/체인/워클릿 로더)
│   │   └── worklets/     # bitcrusher · gate · deesser · pitchshift (AudioWorkletProcessor)
│   ├── state/
│   │   ├── store.js      # 상태 + Undo/Redo (문서 키 스냅샷, merge 태그 병합), 레이어 인식 isTrackAudible/trackGainDb
│   │   ├── storage.js    # serialize/deserialize v2(검증), extractJson, 공유 링크 encode/decode, autosave, 라이브러리 CRUD
│   │   ├── samples.js    # 사용자 샘플 IndexedDB + resolveSampleUrl
│   │   └── clipboard.js  # 트랙 클립보드(메모리 + 시스템 클립보드 미러)
│   ├── ui/
│   │   ├── sequencer.js  # 그리드 + 패드 제스처 + 트랙 메뉴 + 트랙 추가 행 + 파일 드롭
│   │   ├── transport.js  # 툴바(Undo/Redo, Export 메뉴: WAV/MP3/JSON/공유 링크, 박자/해상도), BPM/Swing, 제목
│   │   ├── controls.js   # 노브 스트립 + 타임라인(Length/Loop/모드/Generate/🎲)
│   │   ├── library.js    # Save/라이브러리 다이얼로그/JSON 가져오기/◀▶ 네비
│   │   ├── drawer.js     # 우측 패널 탭 컨테이너
│   │   ├── fxPanel.js    # Track FX / Master FX 체인 에디터 + Presets(A/B, 복사/붙여넣기, 사용자 프리셋)
│   │   ├── aiPanel.js    # AI 어시스트 탭
│   │   ├── layers.js     # 레이어 바 + 트랙 메뉴 항목
│   │   ├── tracks.js     # 트랙 추가 메뉴, 샘플 교체/업로드/드롭
│   │   ├── onboarding.js # 첫 방문 코치마크
│   │   ├── dialog.js     # <dialog> 래퍼: openDialog / promptDialog / confirmDialog
│   │   ├── knob.js       # 노브(선형/로그, 바이폴라)
│   │   └── shortcuts.js  # 전역 단축키 + 도움말
│   ├── ai/
│   │   ├── promptBuilder.js  # 현재 상태 + 템플릿 → 프롬프트 문자열
│   │   └── responseParser.js # 응답 텍스트 → JSON 추출·검증·정규화, applyAiResult
│   ├── i18n/
│   │   ├── index.js      # t/tn, 언어 감지·저장(beatmix:locale), setLocale/onLocaleChange, applyStatic(data-i18n*)
│   │   └── en.js · ja.js · ko.js  # UI 문자열 사전(키 집합 동일, en이 기준)
│   └── data/
│       ├── kit.js        # DEFAULT_KIT, EXTRA_INSTRUMENTS, SAMPLE_LIBRARY, pickColor
│       ├── presets.js    # 기본 패턴 11개
│       ├── fxPresets.js  # 필터 체인 프리셋 16개
│       └── promptTemplates.js # 장르 템플릿 12개 + AI_MODES + 모드별 지시문(영어)
├── vendor/lamejs/        # lame.min.js (LGPL, 수정 없음) + LICENSE + NOTICE
├── tools/                # 분석 CLI, browser-check*.cjs(기능 검사, -i18n: 룰러/푸터/언어), ux-audit.cjs(접근성/레이아웃), i18n-check.cjs(사전 정합성)
├── drum-assets/
└── design.md
```

### 5.3 데이터 모델 — 저장/내보내기 포맷 v1 (`js/state/storage.js`)
```json
{
  "format": "beatmix",
  "version": 1,
  "name": "My Beat",
  "bpm": 120,
  "swing": 0,
  "timeSignature": "4/4",
  "resolution": 16,
  "stepsPerBar": 16,
  "bars": 1,
  "song": { "mode": "buildup", "loop": true },
  "tracks": [
    {
      "id": "kick", "name": "Kick", "file": "kick", "sample": "drum-assets/pearlkit-kick.wav", "useSynth": false,
      "synth": "kick", "colorIndex": 7, "gain": 0, "pan": 0, "pitch": 0, "mute": false, "solo": false,
      "steps": [1, 0, 0, 0, 0.8, 0, 0, 0, 1, 0, 0, 0, 0.8, 0, 0, 0]
    }
  ]
}
```
- `steps`는 벨로시티 배열(0 = Off, 0.01~1 = On)이 기본이고, 가져오기 때는 `"x.oX"` 표기와 `[{on, velocity}]` 배열도 받는다(AI 교환 포맷과 동일한 규칙).
- `resolution`이 없는 파일은 `stepsPerBar`와 박자로 추론한다. 알 수 없는 트랙 `id`는 기본 킷(`id` 또는 `id-n`)에서 이름/샘플/합성기를 보완하고, 모르는 `synth`는 경고 후 대체한다.
- 향후 추가 예정 필드: `tracks[].fxChain`, `masterFxChain`(Phase 3), `layers`(Phase 5). `version`을 올릴 때 `deserialize`에 마이그레이션을 둔다.
- 라이브러리 항목: `{ id, name, savedAt, data }`(`data` = 위 포맷). 자동 저장: `{ version, savedAt, data, ui: { locked, dirty, selectedTrackId, savedId } }`.

#### AI 교환 포맷 (프롬프트에 포함되는 출력 스키마)
AI가 반환해야 하는 JSON은 저장 포맷보다 단순하게 유지해 생성 성공률을 높인다.
```json
{
  "format": "beatmix-ai",
  "version": 1,
  "mode": "full | parts | layer | variation | fx",
  "bpm": 90,
  "stepsPerBar": 16,
  "bars": 1,
  "swing": 20,
  "layerName": "Lo-fi Groove",
  "tracks": [
    { "id": "kick",   "steps": "x...x...x...x..." },
    { "id": "snare",  "steps": "....x.......x..." },
    { "id": "hihat",  "steps": [0.8, 0, 0.5, 0, 0.8, 0, 0.5, 0, 0.8, 0, 0.5, 0, 0.8, 0, 0.5, 0.3] }
  ],
  "fx": {
    "master": [{ "type": "lowpass", "params": { "cutoff": 6000 } }],
    "tracks": { "snare": [{ "type": "reverb", "params": { "decay": 1.2, "mix": 0.25 } }] }
  }
}
```
- `steps`는 두 표기를 모두 허용한다: 문자열(`x` = On, `.` = Off, `X` = 강세, `o` = 약세) 또는 벨로시티 숫자 배열(0~1).
- `tracks[].id`는 프롬프트에 명시된 트랙 ID 중에서만 사용하도록 요구한다. 새 트랙이 필요하면 `"id": "new:shaker"` 형태로 요청하고 앱이 기본 샘플을 매핑한다.
- `fx`, `swing`, `layerName`은 선택 필드다.

### 5.4 필터 모듈 공통 인터페이스
```js
// 모든 필터는 동일한 형태로 구현해 체인에서 교체 가능하게 한다.
{
  type: 'delay',
  input: AudioNode, output: AudioNode,
  params: { time: { min, max, default, unit }, /* ... */ },
  set(name, value), get(name), setEnabled(bool), serialize(), dispose()
}
```

### 5.5 브라우저 제약 및 대응
- 자동 재생 정책: 첫 사용자 제스처 이후 `AudioContext.resume()` 호출.
- `AudioWorklet`은 HTTPS 또는 localhost에서만 동작 → 개발 시 로컬 서버 필수.
- 샘플은 첫 재생 전 프리로드하고 `decodeAudioData` 결과를 캐시한다.
- 탭 비활성화 시 스케줄러 지연 대응(look-ahead 크게, 복귀 시 재동기화).

### 5.6 비기능 요구사항
- 재생 타이밍 지터 < 5 ms.
- 첫 인터랙션까지(초기 로드) 2초 이내(샘플 lazy load 허용).
- Chrome, Edge, Firefox, Safari 최신 2버전 지원.
- 저장 데이터 하위 호환(`version` 필드로 마이그레이션).

---

## 6. 개발 계획

### Phase 0 — 설계
1. `.vscode/references/` 이미지를 분석해 `design.md` 작성(레이아웃, 디자인 토큰, 컴포넌트 목록, 상태별 스타일).
2. 데이터 모델과 필터 인터페이스 확정.

### Phase 1 — 시퀀서 MVP ✅
1. 프로젝트 골격(`index.html`, CSS 토큰, 모듈 구조).
2. 오디오 엔진: `AudioContext`, look-ahead 스케줄러, 신스 합성기 9종(샘플 재생 경로 포함).
3. 그리드 UI: 트랙 × 16스텝 원형 패드, 벨로시티, 플레이헤드, 재생/정지, BPM/스윙/탭 템포.
4. 트랙 Mute/Solo/Volume/Pan/Pitch, 트랙별 미니 파형(클릭 시 미리듣기), 기본 패턴 3개, 트랙 퀵 패턴 메뉴.
5. **타임라인**(길이 입력→마디 확장, 틀 고정 가로 스크롤, 초 룰러, 플레이헤드 자동 스크롤, seek, Loop 스위치, Generate 어레인지).
6. **WAV 내보내기**(오프라인 렌더 + 버튼 내 진행률).

### Phase 2 — 편집 및 저장 ✅
1. 벨로시티 편집 UX(패드 세로 드래그 + 툴팁, 휠, Shift+클릭 액센트, 우클릭 Accent/Normal/Ghost/Off), 스윙, 박자/스텝 해상도 선택 + 리샘플링.
2. 스토어 Undo/Redo(100단계, 연속 편집 병합) + 툴바 ↶ ↷.
3. 자동 저장/복원, 이름 저장·라이브러리(목록/불러오기/삭제/새 패턴), JSON 내보내기(파일·클립보드)/가져오기(붙여넣기·파일, 검증·경고).
4. 키보드 단축키 전체(§2.9, AI 패널 제외) + `?` 도움말, 트랙 복사/붙여넣기/복제(Ctrl+D), 우클릭 트랙 메뉴, 키보드 스텝 커서.

### Phase 3 — 필터 시스템 ✅
1. 필터 공통 인터페이스 + 체인 라우팅(트랙/마스터), 오프라인 렌더 동일 적용.
2. 기본 필터: Volume, Pan, Delay, Reverb, Low/High-pass, Distortion, Compressor, Limiter.
3. 체인 UI(드로어 카드: 드래그·키보드 정렬, 바이패스, 로그 노브, 초기화, 설명), 신호 흐름 스트립, 복사/붙여넣기.
4. 필터 프리셋 16개 + 사용자 프리셋(저장/이름 변경/삭제/검색/카테고리), A/B 비교.

### Phase 4 — 확장 필터 ✅
1. Chorus, Flanger, Phaser(단수 선택), Tremolo, Auto-Wah, Tone EQ, Band-pass/Notch.
2. `AudioWorklet` 기반: Gate/Expander, Bitcrusher, Pitch Shift(그래뉼러), De-esser.

### Phase 5 — AI 어시스트 & 레이어 ✅
1. 레이어 데이터 모델(`layers[]`, `track.layerId`) + 레이어 바(색·이름·M/S·dB·⋮, Flatten), 트랙 ⋮ 메뉴로 이동.
2. AI 교환 포맷(§5.3) + `responseParser.js`(추출·검증·정규화·적용).
3. `promptBuilder.js` + 장르 12 템플릿 / 모드 5종, 편집 가능한 미리보기, 클립보드 복사, 사용자 템플릿.
4. AI 탭: 붙여넣기 → 검증 결과 → 미리듣기(점선, 임시 적용) → 적용 방식(교체/레이어/빈 트랙) + 템포 적용 → Undo 한 단계.
5. FX 추천 모드(마스터/트랙 체인 JSON 적용).

### Phase 6 — 마무리 ✅
1. 사용자 샘플 업로드(IndexedDB, 드래그 앤 드롭), 샘플 교체 메뉴, 퍼커션/효과음 합성 7종, 트랙 추가, 장르 프리셋 11개.
2. MP3 내보내기(`vendor/lamejs`), 공유 링크(`#p=`).
3. 온보딩 코치마크 3단계(도움말에서 다시 보기), 필터 설명/예시, 접근성 점검(`tools/ux-audit.cjs`: 접근 가능한 이름·포커스 링·대비·터치 타깃·reduced-motion·레이아웃 넘침·성능), 태블릿(768–1023) 레이아웃 보정.
4. 검증은 Chromium(Playwright)로만 자동화. Firefox/Safari는 수동 확인 필요(AudioWorklet·CompressionStream·`<dialog>` 모두 최신 2버전에서 지원).

### 로드맵 이후 추가 (2026-09-24) ✅
1. 타임라인 룰러: 시간(1/0.5/0.1초)·마디·박자(`1.2`)·스텝 눈금, 드래그 스크롤, 클릭 = 일시정지 + 재생 위치 마커(`playFrom`), ⏮/`Home`, 정지 중 마커 표시(§2.5).
2. 푸터: 크레딧 `Generated by HWANG, Powered by AI.` + 🌐 언어 메뉴.
3. UI 다국어(영어/일본어/한국어, §2.10) — `js/i18n/`, 395개 키, 실시간 전환.
4. 버그: 드로어 안 메뉴에서 `Esc`가 메뉴와 드로어를 함께 닫던 문제 수정.

### 추가 (2026-12-05) ✅
1. 크레딧을 `Generated by HWANG, Powered by AI.`로 변경.
2. Master FX 상시 노출: 1440px 이상에서 오른쪽 패널 기본 도킹, 그 아래에서는 가장자리 탭 → 오버레이(§2.9, design.md §3.2/§4.12). `tools/browser-check-fx.cjs`에 패널 검사 14개 추가.
3. 상단바의 Master FX 버튼 제거(진입점은 오른쪽 패널/가장자리 탭 하나). 패널 열림·닫힘 슬라이드와 앱 폭 변화를 같은 시간·이징으로 동기화(닫힘 슬라이드 추가). 워드마크 `beatmix` → `BeatMix`.
4. Windows 데스크톱 배포: `tools/make-desktop.cjs`가 TauriWebview 셸(siriz/tauri_webview 릴리스 exe)에 앱을 담아 `BeatMix-v<version>-windows-x64.zip`을 만든다(GitHub Release 자산). 샘플 팩이 없을 때는 경고 대신 안내 토스트 한 번(`sample.packMissing`).

### 다음 후보 (로드맵 이후)
- 8,000패드 이상 타임라인의 가상 스크롤(현재 60마디·9,600패드에서 스텝 토글 재렌더 13 ms, 재생 60 fps로 문제 없음).
- 홀수 박자 전용 랜덤화/어레인지 어휘, 스윙 곡선 옵션.
- 사용자 샘플 관리 화면(목록/삭제/이름), 샘플 트리밍.
- Firefox/Safari 실기 점검.

### 완료 기준(Definition of Done)
- 각 Phase의 기능이 키보드/마우스 모두로 동작한다.
- 저장 → 새로고침 → 복원이 손실 없이 동작한다.
- 콘솔 에러 없이 4개 브라우저에서 재생된다.
- AI 어시스트: Copilot / Gemini / Claude 각각에서 생성한 프롬프트로 받은 응답이 수정 없이 파싱·적용된다(잘못된 응답은 명확한 오류 메시지를 보여준다).
- 새 UI 문자열은 세 언어 사전에 모두 있고(`node tools/i18n-check.cjs` OK), 영어/일본어 UI에 한글이 남지 않는다(`tools/browser-check-i18n.cjs`).
