# IssuRO (이슈로)

[![License: All Rights Reserved](https://img.shields.io/badge/License-All%20Rights%20Reserved-A52A35)](./LICENSE)

팀 프로젝트의 GitHub 이슈를 지하철 노선도처럼 보여 주는 서비스예요. 담당자 한 명이 노선 하나, 이슈 하나가 역 하나예요. 누가 무엇을 맡았고, 어떤 이슈가 막혀 있고, 무엇부터 풀면 되는지 한눈에 볼 수 있어요.

이름은 Issue + Route + 路(길 로)에서 왔어요. 영문 표기는 `IssuRO`, 한글은 이슈로예요.

**사이트:** https://issuro.vercel.app (GitHub 로그인 지원)

**예시:** [alley-crm 이슈 노선도 보기](https://issuro.vercel.app/Leave-421/alley-crm) · [예시 데이터 노선도](https://issuro.vercel.app/?example=1) (GitHub를 조회하지 않아요)

## 쓰는 법

1. 첫 화면에서 저장소를 골라요.
   - **첫 화면:** 아직 발급 전인 승차권 모양 카드에 「GitHub로 로그인」 버튼 하나만 있어요. 로그인 없이 보려면 `/owner/repo` 링크로 바로 열 수 있어요. 로그인 서버가 없는 곳(정적 파일만 올린 곳)에서는 공개 저장소 주소를 넣는 칸과 개인 토큰 설정이 나와요.
   - **GitHub로 로그인하면:** 같은 자리의 카드가 내 승차권으로 바뀌어요. 저장소 목록에는 IssuRO를 연결한 저장소(비공개 포함)와 연결 없이 볼 수 있는 공개 저장소가 계정 · 조직별로 묶여 나와요. 목록에 없으면 「+ 조직 · 저장소 더 가져오기」로 더 연결하거나 공개 저장소 주소를 직접 넣어요. 새로 만든 저장소가 안 보이면 「목록 새로고침」을 눌러요.
   - `/?example=1`로 열면 GitHub를 조회하지 않고 예시 데이터로 노선도를 보여줘요(소개 · 포트폴리오용 링크).
2. 주소가 GitHub처럼 `/owner/repo` 형태로 바뀌어요(예: `issuro.vercel.app/Leave-421/alley-crm`). 예전 `?repo=owner/repo` 링크도 그대로 열려요. 이 링크를 보내면 받은 사람은 바로 같은 노선도를 볼 수 있어요.
3. 팀 진행률 노선 끝의 「+ 마감일 추가」를 눌러 프로젝트 마감일을 넣으면 D-day가 함께 보여요. 날짜를 누르면 언제든 고치거나 지울 수 있고, 「링크 복사」로 복사한 링크에는 마감일(`?due=2026-12-31`)이 함께 들어가서 팀원도 같이 볼 수 있어요. 마감 3일 전부터는 D-day가 주황색, 지나면 빨간색으로 바뀌어요. 마감일은 저장소마다 이 브라우저에 기억해 둬서, 같은 저장소를 다시 열면 그대로 나와요.
   - **마감일 저장소를 연결한 사이트**([설정](#마감일-저장소-선택))에서는 바꾼 날짜가 사이트에 저장돼서 모두에게 보여요. 예전에 보낸 링크로 들어와도 가장 최근 날짜가 나와요. GitHub로 로그인했고 그 저장소에 쓰기 권한이 있는 사람만 바꿀 수 있고, 비공개 저장소의 날짜는 로그인해서 그 저장소를 볼 수 있는 사람에게만 보여요. 이미 열어 둔 화면은 새로고침해야 바뀌고, GitHub에서 저장소 이름을 바꾸면 한 번 다시 저장해야 해요.

## 볼 수 있는 것

- **팀 현황:** 팀 전체 이슈 수, 완료한 수, 남은 수를 보여주고, 팀 진행률은 열차가 달리는 노선처럼 그려요. 노선 끝에는 마감일이 있어요.
- **담당자별 노선도:** 담당자 한 명이 노선 하나(사람마다 늘 같은 색)이고, 이슈가 역이에요. 완료(체크) → 진행 중(굵은 테두리 + 그 역 위 작은 열차) → 바로 시작(흰 역) → 기다리는 중(점선 역) 순서로 놓이고, 상태가 바뀌는 곳에서 노선이 완만하게 꺾여요. 다른 이슈가 가장 많이 기다리는 이슈(가장 큰 병목)는 이중 원으로 표시해요. 범례는 완료 · 진행 중 · 바로 시작 · 기다리는 중 네 가지만 보여주고, 드문 상태(목으로 시작 가능, 선행 확인 필요)는 가까운 모양으로 그린 뒤 말풍선에 원래 상태를 적어요. 역에 마우스를 올리거나 탭하면 상태 · 제목 · 담당자 · 진행 중으로 본 근거 · 기다리는 이슈를 말풍선으로 보여주고, 역을 누르면 「이슈 전체 보기」에서 그 이슈까지 가는 길을 보여줘요. 역이 아닌 줄의 빈 곳을 누르면 그 사람의 노선 순서가 열려요. 범례 숫자는 팀 전체 합계예요. GitHub로 로그인한 본인의 이름에는 노선 색 「나」 표시가 붙어요. 이슈가 많은 노선은 한 번에 14개씩(휴대폰은 7개씩) 보이고, 진행 중인 역이 먼저 보여요. 나머지는 양옆 화살표나 스크롤로 넘겨 봐요.
- **요약 카드 3개 (지금 확인할 것):** 노선도 바로 위에서 가장 많이 기다리는 이슈(이슈 단위) · 누가 먼저 끝내야 하나(사람 단위) · 고쳐야 할 이슈를 한 줄씩 보여줘요. 「전체 보기」를 누르면 5개까지 펼쳐지고, 다음에 열 때도 그대로예요.
- **탭 3개:** 담당자 노선 순서 · 이슈 전체 보기 · 고쳐야 할 이슈. 로그인하면 내 노선부터 열려요.
- **담당자 노선 순서:** 남은 이슈를 끝내는 순서대로 세우고, 이슈마다 필수 선행(먼저 끝나야 하는 이슈, 역보다 살짝 위의 카드) · 추천 선행과 이 이슈가 끝나면 시작할 수 있는 이슈를 보여줘요. 선행이 같은 노선의 바로 위 역이면 카드를 또 그리지 않아요. 「다음에 할 이슈」에는 지금 손댈 수 있는 이슈를 근거와 함께 최대 3개 보여주고, 진행 중인 이슈에는 연결된 열린 PR 번호도 나오고(여러 개면 가장 최신 하나만), 누르면 GitHub의 그 PR로 가요. 이슈끼리 서로 기다리면 경고해요. 이슈를 모두 끝낸 사람은 버튼 뒤쪽에 나오고, 누르면 끝낸 이슈 목록을 보여줘요. 넓은 화면에서는 아래로 스크롤해도 탭과 담당자 버튼이 위에 고정돼서 바로 다른 사람의 노선으로 바꿀 수 있어요.
- **이슈 전체 보기:** 번호나 제목으로 찾고, 담당자 · 상태로 거른 뒤 눌러서 고르면, 그 이슈를 시작하기 전에 끝나야 하는 이슈를 단계별로 보여줘요.
- **고쳐야 할 이슈:** 노선도가 정확하게 그려지도록 확인할 이슈를 모아 보여줘요. 선행 번호를 못 찾은 이슈, 서로를 선행으로 적어 서로 기다리는 이슈, 담당자가 없는 이슈, 선행이 안 끝났는데 진행 중인 이슈 네 가지이고, 「GitHub에서 고치기」로 그 이슈를 바로 열 수 있어요.

## 이슈 만드는 법

이슈는 기획을 확정한 AI 대화에서 만드는 걸 기준으로 해요.

1. Claude, Codex 같은 AI와 기획을 확정해요.
2. 페이지 오른쪽 위(PC 화면) 또는 첫 화면 아래의 「이슈 만드는 법」에서 프롬프트를 복사해 그 대화에 붙여 넣어요. 담당자, 선행, 브랜치, PR 규칙이 모두 들어 있어요. AI가 저장소와 모르는 것을 물어보면 답해 주세요.
3. AI가 보여주는 이슈 목록을 확인하고 좋다고 하면, AI가 순서대로 이슈를 만들고 실제 번호를 선행에 채워요.
4. 이슈가 다 만들어지면 IssuRO에서 그 저장소를 불러와요.

직접 이슈를 쓸 때는 아래 내용을 지켜요.

1. **담당자(Assignees)를 지정해요.** 노선은 담당자 기준이에요.
2. **본문에 선행 이슈를 번호로 적어요.** 선행이 없으면 `없음`이라고 적어요. 꼭 기다리지 않아도 되는 이슈는 `추천 선행`에 따로 적어요.
3. **끝나면 이슈를 닫아요.** 닫힌 이슈는 완료로 보고, 그 이슈를 기다리던 이슈는 바로 풀려요. PR에 `Closes #12`를 적어 두면 머지할 때 GitHub가 알아서 닫아 줘요.

저장소의 `.github/ISSUE_TEMPLATE/task.md`에 [templates/task.md](templates/task.md)를 넣어 두면, 새 이슈를 만들 때 양식이 자동으로 채워져요.

## 선행 관계 적는 법

이슈 본문에 아래 중 하나로 적으면 선행 관계로 읽어요.

```
### 선행
- #12
- #15
```

```
Depends on #12
Blocked by #12, #15
선행: #12
```

- 제목은 `선행` · `선행 이슈` · `의존` · `의존 관계` · `Depends on` · `Dependencies` · `Blocked by` · `Prerequisites` 모두 돼요. 그 제목 아래 적힌 이슈 번호를 다음 제목이 나올 때까지 읽어요.
- `#12` 대신 같은 저장소의 이슈 주소(`https://github.com/owner/repo/issues/12`)를 적어도 돼요.
- 자기 자신의 번호는 선행에서 빼요.

### 추천 선행

안 끝나도 시작할 수 있지만 먼저 끝나 있으면 내 일이 줄어드는 이슈는 선행 대신 여기에 적어요. 예를 들어 「로그인 화면 만들기」라면 「화면 디자인 확정」은 선행, 「공통 버튼 만들기」는 추천 선행이에요.

```
### 추천 선행
- #7
```

- 이슈의 상태와 병목 계산에는 영향을 주지 않아요. 역의 말풍선, 담당자 노선 순서, 이슈 전체 보기에서 「추천 선행」으로 안내만 해요.
- 아직 안 끝난 것만 보여줘요. 진행 중이거나 끝난 이슈에는 나오지 않아요. 선행에도 적혀 있으면 선행으로만 봐요.


## 진행 상태는 저절로 바뀌어요

라벨을 따로 붙이지 않아도 아래 흔적을 보고 진행 중으로 표시해요.

- **이슈 번호가 들어간 브랜치:** 이슈 화면의 Development → 「Create a branch」로 만든 `12-로그인-화면` 같은 브랜치, 또는 `feat/12-login`처럼 이슈 번호를 넣은 브랜치
- **`Closes #12`가 적힌 열린 PR** (`Fixes`, `Resolves`도 돼요). PR이 기본 브랜치에 머지되면 GitHub가 이슈를 완료로 닫아 줘요.
- **GitHub 진행 중 라벨:** 브랜치나 PR 없이 작업할 때. `in progress` · `in review` · `wip` · `doing` · `진행 중` · `리뷰 중` 라벨을 진행 중으로 봐요.

`mock ready` · `contract ready` · `목으로 시작` · `계약 확정` 라벨이 있으면, 선행이 남아 있어도 목으로 시작 가능으로 봐요.

## 승인해야 할 PR · 승인된 내 PR

「지금 확인할 것」 옆에 아직 승인이 없는 열린 PR 개수와, 가장 최근에 올라온 시간을 보여줘요. 누르면 GitHub의 그 목록으로 가요. 로그인하면 내가 올린 PR은 빼고, 로그인하지 않으면 「승인 안 된 PR」이라는 이름으로 누가 올렸든 모두 세요. 초안(Draft) PR은 세지 않아요. 승인됐지만 아직 머지하지 않은 PR도 빠져요. 없으면 「0개」, GitHub에서 확인하지 못했으면 「확인 못 함」으로 나와요. 이슈를 새로 불러올 때 함께 확인해요.

로그인하면 그 옆에 「승인된 내 PR」 개수도 나와요. 승인을 받아서 이제 머지하면 되는 내 PR이에요. 머지하거나 닫으면 줄어들고, 승인이 취소되거나 수정 요청을 받아도 줄어들어요. 두 숫자는 GitHub에 한 번에 물어봐요.

휴대폰에서는 GitHub 앱이 깔려 있으면 앱이 켜져요. PR이 하나면 바로 그 PR로, 아니면 그 저장소의 열린 PR 목록으로 가요. 조건이 붙은 목록 주소는 GitHub가 앱에서 열지 않게 해 두어서, 앱에서는 열린 PR이 모두 보여요.

### 저장소 여러 개 띄우기

노선도를 열면 위쪽에 저장소 탭이 생겨요. 탭을 누르면 저장해 둔 노선도가 바로 뜨고, 「저장소 추가」로 더 띄울 수 있어요(최대 20개). 1분마다 도는 자동 확인은 **지금 보고 있는 저장소만** 해서, 여러 개를 띄워도 조회가 늘지 않아요. 탭은 이 브라우저에 사람마다 따로 기억하고, 로그아웃하면 지워요.

### PR 알림

프로필 메뉴의 「PR 알림」을 켜면, 승인해야 할 PR이 새로 생기거나 내 PR이 승인됐을 때 브라우저 알림이 와요. 누르면 그 PR로 가요. 아이폰에서는 노선도 위에 GitHub에서 열지 묻는 창이 뜨고, 「열기」를 누르면 GitHub 앱의 그 PR로 가요(앱이 없으면 웹). 처음에는 꺼져 있고, 켠 브라우저에만 적용돼요. 브라우저에서 알림을 차단했으면 스위치를 누를 때 푸는 방법을 주소창 아래에 잠깐 알려주고, 허용으로 바꾸면 바로 켜져요. GitHub로 로그인했을 때만 쓸 수 있어요.

- **이슈로 탭을 닫아도** 와요. 브라우저를 완전히 껐으면 다시 켤 때 와요(하루가 지난 알림은 버려요).
- **위쪽 탭에 띄워 둔 저장소만** 알려줘요. 탭을 닫으면 그 저장소의 알림도 멈춰요. 30일 동안 IssuRO를 열지 않으면 보내지 않고, 다시 열면 이어져요.
- **IssuRO GitHub App을 설치한 저장소만** 돼요. 설치하지 않은 저장소에서는 스위치 아래에 알려줘요.
- 승인 알림은 **첫 승인 때 한 번만** 와요. 승인이 취소된 뒤 다시 승인되면 그때 한 번 더 와요.
- 누군가 승인했거나 머지 · 닫힌 PR의 알림은 소리 없이 「✅ 처리된 PR이에요」로 바뀌어 남아요. 브라우저를 껐다 켰을 때도 그사이 처리된 PR은 알리지 않아요. (Safari에서는 바뀌지 않아요)
- 로그아웃하면 그 브라우저의 알림도 꺼져요. 휴대폰은 안드로이드 Chrome에서 되고, 아이폰은 iOS 16.4부터, Safari의 공유 → 「홈 화면에 추가」로 추가한 IssuRO를 열어서 켜야 돼요. 알림은 기기마다 따로 켜요.

1분마다 물어보지 않고, PR에 변화가 있을 때만 GitHub가 서버로 알려 주는 방식(웹훅)이에요. 켜는 방법은 [PR 알림 설정](#pr-알림-설정-선택)에 있어요.

## 상태 기준

| 상태 | 역 모양 | 뜻 |
| --- | --- | --- |
| 바로 시작 | 굵은 테두리의 흰 역 | 적힌 선행 이슈가 없거나, 모두 닫혔어요 |
| 진행 중 | 굵은 노선 색 테두리 역 + 위에 열차 | 이슈 번호가 들어간 브랜치나 열린 PR, 또는 GitHub 진행 중 라벨이 있어요 |
| 목으로 시작 가능 | 반만 채운 역 | 선행이 남았지만 계약 라벨이 있어요 |
| 기다리는 중 | 회색 점선 역 | 열려 있는 선행 이슈가 남아 있어요 |
| 선행 확인 필요 | 노란 점선 역 | 적힌 선행 번호가 이슈 목록에 없어요 (잘못 적은 번호, PR 번호 등) |
| 완료 | 노선 색으로 채운 역 + 체크 | 이슈가 닫혔어요 (어떤 이유로 닫혔든) |

## 로그인과 조회 한도

GitHub는 로그인하지 않은 조회를 **공인 IP마다** 시간당 60번으로 제한해요. 같은 와이파이를 쓰는 사람들은 이 한도를 함께 써서, 다른 팀이 조회하면 내 한도도 줄어요.

| | 로그인 안 함 | GitHub로 로그인 | 개인 토큰 (고급 설정) |
| --- | --- | --- | --- |
| 조회 한도 | 공인 IP마다 시간당 60번 | 내 계정 한도 (시간당 5,000번) | 토큰 주인 계정 한도 |
| 볼 수 있는 저장소 | 공개 | 공개 + 연결할 때 고른 비공개 저장소 (GitHub App 방식) | 토큰 권한에 따라 비공개까지 |
| 조회 경로 | 브라우저 → GitHub | 브라우저 → 이 사이트 서버 → GitHub | 브라우저 → GitHub |
| 토큰 위치 | 없음 | 서버의 암호화 쿠키 (브라우저 JS에서 읽을 수 없음) | 내 브라우저 저장소 |

- 로그인은 GitHub 공식 인증 화면에서 해요. 서버 설정에 따라 두 방식 중 하나로 동작해요.
  - **GitHub App 방식 (`GITHUB_APP_SLUG`가 있을 때, 권장):** IssuRO를 설치한 내 계정 · 조직의 저장소가 계정별로 묶여서 바로 나와요. 설치할 때 고른 저장소만, **비공개 저장소도 읽기 전용으로** 읽어요. 목록에 없는 저장소는 「+ 조직 · 저장소 더 가져오기」에서 GitHub 설치 화면으로 가서 고르면 돼요. 조직 관리자가 아니어도 설치를 요청할 수 있어요. 공개 저장소 주소를 직접 넣는 칸도 그대로 있어요.
  - **OAuth App 방식 (`GITHUB_APP_SLUG`가 없을 때):** 권한은 **`read:org`(조직 멤버십 읽기)** 하나만 요청해요. 내가 속한 조직 목록을 읽는 데만 쓰고, 저장소 · 이슈 · PR은 공개 정보만 읽어요. 조직이 OAuth App 접근 제한을 켜 두면(새 조직은 기본으로 켜짐) 조직 관리자가 승인해야 그 조직이 보여요.
  - 어느 방식이든 아무것도 바꿀 수 없어요.
- 마지막 GitHub 응답 기준의 남은 조회 횟수와 초기화 시각(한국 시간)은 프로필 메뉴에 있어요. 로그인하지 않았거나 한도가 얼마 남지 않았을 때는 노선도 아래에도 보여줘요.
- 노선도를 열면 이 브라우저에 저장해 둔 결과를 먼저 보여줘요. 로그인했거나 개인 토큰을 쓰면, 보고 있는 동안 1분마다 바뀐 게 있는지 확인하고 바뀌었을 때만 새로 불러와요. 다른 탭으로 가면 쉬고, 돌아오면 다시 확인해요. GitHub 닉네임이나 프로필 사진을 바꿨으면 프로필 메뉴 오른쪽 위의 새로고침 아이콘(↻)을 누르면 돼요. 이 아이콘은 프로필만 새로 가져와요.
- 로그인하지 않으면 자동으로 확인하지 않아요(조회 한도가 시간당 60번이라서요). 이때는 「GitHub에서 업데이트」 버튼이 나와요. 마지막으로 불러온 지 30분이 지났을 때만 노선도를 열면서 다시 불러와요.
- 같은 저장소를 30초 안에 다시 불러오지 않고, 바뀐 게 없으면 GitHub에 `If-None-Match`로 물어봐요. 로그인 · 개인 토큰 상태에서 304 응답은 조회 한도를 쓰지 않아요.
- 로그인 기능은 이 사이트 서버(Vercel Functions)가 있을 때만 보여요. 서버 없이 정적 파일만 올린 곳에서는 로그인 없이 동작하고, 첫 화면에 저장소 주소 입력 칸과 개인 토큰 설정이 나와요. 로그인 서버가 있는지는 처음 한 번만 확인하고(`/api/auth/me`), 없으면 하루 동안 다시 묻지 않아요.
- 로그인하면 노선도 화면 오른쪽 위에 프로필 사진이 보여요. 사진을 누르면 아이디 · 조회 방식 · 남은 조회 횟수 · 로그아웃 메뉴가 열려요. 로그아웃하면 보던 저장소에 남지 않고 첫 화면으로 가요.
- 한 번 로그인하면 GitHub가 만료되는 토큰을 주는 경우 약 6개월(그 안에 한 번이라도 쓰면 계속 연장), 만료 없는 토큰을 주는 경우 30일 동안 로그인이 유지돼요.

## 비공개 저장소 (개인 토큰)

GitHub App 방식으로 로그인하면 설치한 비공개 저장소를 바로 볼 수 있어요. OAuth App 방식 로그인은 저장소 권한을 요청하지 않아서(`read:org`만 요청) 공개 저장소만 읽어요. 비공개 저장소까지 읽으려면 저장소 수정 권한이 포함된 `repo` 권한을 받아야 해서, 대신 로그인 기능이 없는 곳에서 **읽기 전용 개인 토큰**을 쓸 수 있게 했어요.

1. GitHub → Settings → Developer settings → **Fine-grained personal access tokens** → Generate new token
2. Resource owner: 저장소 주인(개인 또는 조직), Repository access: **Only select repositories**에서 볼 저장소만 고르기
3. Repository permissions에서 모두 **Read-only**로: **Issues**(필수), **Contents**(이슈 번호가 들어간 브랜치로 진행 중 판단), **Pull requests**(PR의 `Closes #12`로 진행 중 판단). Metadata: Read-only는 자동으로 켜져요. 쓰기 권한은 하나도 필요 없어요.
4. 만든 토큰(`github_pat_…`)을 첫 화면의 「비공개 저장소는 개인 토큰으로 열기」에 넣고 저장소 주소와 함께 열기 (이 설정은 로그인 기능이 없는 곳에서만 첫 화면에 나와요)

토큰은 이 브라우저에만 보관하고(「기억하기」를 안 고르면 탭을 닫을 때 지워짐) `api.github.com`에만 보내요. IssuRO 서버로는 보내지 않아요. 조직 저장소는 조직이 fine-grained 토큰을 허용해야 해요.

GitHub 로그인과 개인 토큰이 둘 다 있으면 마지막으로 고른 쪽을 써요. 지금 쓰는 방식은 상단(프로필 또는 「개인 토큰」)에 표시돼요. GitHub에서 로그아웃해도 저장된 개인 토큰을 저절로 쓰지 않고, 「저장된 개인 토큰 쓰기」를 눌러야 써요.

## 파일 구조

```
index.html            화면 뼈대
css/style.css         디자인
js/common.js          공통 도구, 저장소 · 인증 방식, 화면 전체가 함께 쓰는 상태
js/home.js            첫 화면: 승차권(로그인 전 · 후) · 내 저장소 / 조직 저장소 고르기 · 저장소 입력(로그인 없는 곳) · 배경 노선도 · 예시 데이터
js/auth.js            GitHub 로그인 버튼 · 프로필 메뉴 · 조회 한도 안내
js/deps.js            선행 관계 읽기, 담당자 정리, 이슈 상태 판단
js/github.js          GitHub 조회 (로그인 시 서버 경유, ETag 재사용, 조회 한도 처리)
js/render.js          노선, 담당자 노선 순서, 가는 길, 표 그리기
js/alerts.js          PR 알림 켜고 끄기 (프로필 메뉴의 스위치)
js/to-top.js          「맨 위로」 버튼
js/tour.js            처음 한 번 나오는 튜토리얼
sw.js                 PR 알림을 받아 띄우는 서비스 워커
open.html · js/open.js  아이폰에서 알림을 눌렀을 때 오는 주소 (노선도로 보낸다)
js/ask-pr.js          그 노선도 위에서 PR을 GitHub에서 열지 묻는 창
manifest.json         홈 화면에 추가했을 때 앱처럼 열리게 하는 설정 (아이폰 알림에 필요)
js/repo-tabs.js       띄워 둔 저장소 탭
js/layout.js          노선도 위 요약 카드 3개와 노선도 아래 탭 3개
js/pull.js            당겨서 새로고침 (휴대폰)
js/main.js            시작 화면, 버튼, 처음 실행
js/scroll-thumb.js    스크롤할 때만 보이는 얇은 스크롤 막대
api/auth/login.js     GET  /api/auth/login     GitHub 인증 화면으로 보내기 (state · PKCE S256)
api/auth/install.js   GET  /api/auth/install   GitHub App 설치(조직 · 저장소 고르기) 화면으로 보내기
api/auth/callback.js  GET  /api/auth/callback  인가 코드를 토큰으로 바꾸고 세션 쿠키 만들기
api/auth/me.js        GET  /api/auth/me        로그인 상태 (아이디 · 프로필 사진만)
api/auth/logout.js    POST /api/auth/logout    토큰 폐기 · 쿠키 삭제
api/due.js            GET · POST /api/due      저장소의 마감일 읽기 · 저장 (저장소를 연결했을 때만)
api/push.js           POST · DELETE /api/push  PR 알림 켜기 · 끄기
api/webhook.js        POST /api/webhook        GitHub의 PR 신호를 받아 알림 보내기 (서명 확인)
api/github/[kind].js   GET  /api/github/<이름>   로그인 사용자 토큰으로 GitHub 조회 (issues · latest · branches · open-prs · repos · public-repos · orgs · org-repos · installs · install-repos)
server/               함수들이 함께 쓰는 코드 (환경변수, 암호화 세션, 토큰 갱신, 입력 검증)
templates/task.md     저장소에 넣어 쓸 이슈 양식
tests/                단위 · API · 브라우저 테스트와 모의 GitHub 서버
tools/dev-server.mjs  로컬 개발 서버 (정적 파일 + api 함수)
tools/build-example.mjs 예시 노선도만 담은 HTML 파일 만들기 (포트폴리오 등에 올리는 용도)
vercel.json           Vercel 함수 설정 · 보안 헤더
```

## 로컬에서 실행하기

Node.js 22.13 이상이 필요해요.

```bash
npm install
cp .env.example .env.local   # 값 채우기 (아래 환경변수 참고)
npm run dev                  # http://localhost:3000
```

로컬에서 GitHub 로그인까지 시험하려면 GitHub OAuth App을 하나 더 만들어 callback을 `http://localhost:3000/api/auth/callback`으로, `APP_BASE_URL`을 `http://localhost:3000`으로 두면 돼요. `.env.local`이 없으면 로그인 없이 기존 기능만 동작해요.

테스트:

```bash
npm test                     # 단위 + API 테스트 (모의 GitHub 서버 사용)
python3 tests/e2e.py         # 브라우저 테스트 (Playwright 필요)
```

CI: PR을 올리거나 `main`에 올라오면 GitHub Actions(`.github/workflows/ci.yml`)가 위 두 테스트를 자동으로 돌리고, 결과를 PR 화면에 ✅/❌로 보여 줘요. 모의 GitHub 서버만 쓰므로 비밀키는 필요 없어요. 저장소 **Actions** 탭에서 「Run workflow」로 직접 돌릴 수도 있고, 브라우저 테스트 화면은 실행 결과의 `e2e-shots`에서 내려받을 수 있어요.

## 환경변수

| 이름 | 용도 |
| --- | --- |
| `GITHUB_CLIENT_ID` | GitHub App(또는 OAuth App)의 Client ID |
| `GITHUB_CLIENT_SECRET` | GitHub App(또는 OAuth App)의 Client Secret. 서버에서만 써요 |
| `SESSION_SECRET` | 세션 쿠키 암호화 키. 32자 이상 임의 문자열 |
| `APP_BASE_URL` | 서비스 주소 (끝에 `/` 없이). 로그인 callback 주소를 만들 때 써요 |
| `GITHUB_APP_SLUG` | (선택) GitHub App의 URL 이름. `https://github.com/apps/<이 값>`의 `<이 값>` 부분. 넣으면 GitHub App 방식, 없으면 OAuth App 방식 |
| `KV_REST_API_URL` · `KV_REST_API_TOKEN` | (선택) 마감일을 저장할 Upstash Redis. Vercel에서 연결하면 저절로 들어가요. `UPSTASH_REDIS_REST_URL` · `UPSTASH_REDIS_REST_TOKEN` 이름도 돼요 |
| `VAPID_PUBLIC_KEY` · `VAPID_PRIVATE_KEY` · `GITHUB_WEBHOOK_SECRET` | (선택) PR 알림. `node tools/make-push-keys.mjs`로 만들어요. 하나라도 없으면 알림 스위치가 보이지 않아요 |

위 네 값(`GITHUB_CLIENT_ID` · `GITHUB_CLIENT_SECRET` · `SESSION_SECRET` · `APP_BASE_URL`) 중 하나라도 없으면 로그인 기능이 꺼지고 기존 기능만 동작해요. 실제 값은 Vercel 환경변수에만 넣고, `.env`, `.env.local`은 Git에 올리지 않아요(`.gitignore`에 등록돼 있어요).

`SESSION_SECRET` 만들기:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Windows PowerShell:

```powershell
$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
```

## GitHub App 설정 (권장)

1. https://github.com/settings/apps → **New GitHub App** (조직 소유로 만들려면 조직 Settings → Developer settings → GitHub Apps)
2. 입력값
   - **GitHub App name:** IssuRO (원하는 이름. 이 이름이 URL 이름(slug)이 돼요)
   - **Homepage URL:** 서비스 주소 (예: `https://<프로젝트 이름>.vercel.app`)
   - **Callback URL:** 서비스 주소 + `/api/auth/callback`
   - **Expire user authorization tokens:** 켬
   - **Request user authorization (OAuth) during installation:** 끔 (켜도 동작해요)
   - **Enable Device Flow:** 끔
   - **Setup URL:** 서비스 주소 + `/` , **Redirect on update:** 켬 (저장소를 고르고 나면 IssuRO로 돌아와요)
   - **Webhook → Active:** 끔 (PR 알림을 쓰려면 아래 [PR 알림 설정](#pr-알림-설정-선택)에서 켜요)
   - **Repository permissions:** **Contents**, **Issues**, **Pull requests**를 **Read-only**로 (Metadata는 자동으로 Read-only). Organization · Account permissions는 하나도 안 켜요
   - **Where can this GitHub App be installed?:** Any account. 로그인할 때 조직을 고르는 화면이 안 나오고 내 저장소만 보이면 앱이 비공개인 거예요. 앱 설정 → **Advanced** → **Make public**을 눌러요 (저장소나 코드가 공개되지는 않아요)
3. 만든 뒤 화면의 **Client ID**(`Iv…`)를 복사하고, **Generate a new client secret**으로 Client Secret을 만들어 바로 복사해요. **Private key는 만들 필요 없어요** (IssuRO는 사용자 토큰만 써요).
4. 앱 화면 주소 `https://github.com/apps/<slug>`에서 `<slug>`를 확인해요.
5. Vercel 환경변수: `GITHUB_CLIENT_ID` · `GITHUB_CLIENT_SECRET`을 GitHub App 값으로 바꾸고 `GITHUB_APP_SLUG=<slug>`를 추가한 뒤 **Redeploy**.
6. IssuRO에서 「GitHub로 로그인」을 눌러요. 연결된 계정 · 조직이 없으면 GitHub의 조직 · 저장소 고르기 화면으로 바로 이어지고, 고르고 나면 IssuRO로 돌아와요. 조직마다 처음 한 번만 하면 되고, 같은 조직 팀원은 로그인만 하면 돼요. 조직 관리자가 아니면 「Request」로 요청하고 관리자가 승인해야 보여요.

GitHub App 사용자 토큰은 **앱과 사용자 둘 다 접근할 수 있는 저장소**만 읽을 수 있어요. 그래서 설치되지 않은 저장소나 내가 권한 없는 저장소는 보이지 않아요. OAuth App 방식에서 바꾸면 이미 로그인한 사람은 다음에 목록을 열 때 한 번 다시 로그인하라는 안내를 봐요.

## GitHub OAuth App 설정 (GitHub App 대신 쓸 때)

1. https://github.com/settings/developers → **OAuth Apps** → **New OAuth App**
2. 입력값
   - **Application name:** IssuRO (원하는 이름)
   - **Homepage URL:** 서비스 주소 (예: `https://<프로젝트 이름>.vercel.app`)
   - **Authorization callback URL:** 서비스 주소 + `/api/auth/callback` (예: `https://<프로젝트 이름>.vercel.app/api/auth/callback`)
   - **Enable Device Flow:** 끔
3. 만든 뒤 화면의 **Client ID**를 복사해요.
4. **Generate a new client secret**을 눌러 Client Secret을 만들고 바로 복사해요. 이 값은 한 번만 보여요.
5. **Expire user access tokens**를 켜 두면 Access Token이 8시간마다 바뀌고, 서버가 Refresh Token으로 알아서 갱신해요. Refresh Token(6개월)까지 만료되거나 폐기됐을 때만 다시 로그인하라고 안내해요.

OAuth App에는 권한(scope)을 설정하는 곳이 없어요. 이 앱은 로그인할 때 `scope=read:org` 하나만 요청해요.

## Vercel 배포

1. https://vercel.com/new → **Import Git Repository**에서 이 저장소를 골라요. 기존 프로젝트가 아니라 **새 프로젝트**로 만들어요.
2. 설정
   - **Project Name:** 원하는 이름 (예: `issuro`)
   - **Framework Preset:** Other
   - **Root Directory:** `./`
   - **Build Command:** Override를 켜고 비워 두기
   - **Output Directory:** 기본값 (비워 두기)
   - **Install Command:** 기본값
3. **Environment Variables**에 위 네 값을 넣어요. 대상은 **Production**. 값을 바꾼 뒤에는 **Redeploy**해야 반영돼요.
4. **Deploy**를 눌러요. 그 뒤로는 연결된 브랜치에 push할 때마다 다시 배포돼요. 직접 다시 배포하려면 Deployments 목록에서 **Redeploy**를 눌러요.

배포 뒤 `https://<운영 주소>/api/auth/me`를 열면 설정 상태를 확인할 수 있어요. `{"enabled":true,...}`면 로그인이 켜진 거고, `{"enabled":false,"setup":"incomplete"}`면 환경변수 중 빠지거나 잘못된 값이 있다는 뜻이에요(`SESSION_SECRET`은 32자 이상, `APP_BASE_URL`은 끝에 경로 없이 `https://…`). 어떤 변수가 문제인지는 Vercel의 Runtime Logs에 변수 이름만 남겨요.

로그인은 `APP_BASE_URL`과 같은 주소에서만 켜져요. Vercel 미리보기 주소(Preview)에서는 callback 주소가 맞지 않아 로그인이 꺼지고, 로그인 없는 기능만 동작해요.

## 마감일 저장소 (선택)

연결하지 않으면 마감일은 각자의 브라우저와 공유 링크에만 남아요. 연결하면 바꾼 날짜가 모두에게 보여요.

1. https://vercel.com/marketplace/upstash 에서 **Install**을 누르고 **Redis**를 골라 무료(Free) 데이터베이스를 만들어요.
2. 만든 데이터베이스를 이 프로젝트에 연결하고, 환경은 **Production**을 골라요. `KV_REST_API_URL`과 `KV_REST_API_TOKEN`이 환경변수에 저절로 들어가요. 이름 앞에 붙이는 말(prefix)을 넣는 칸이 있으면 이 이름이 그대로 되게 둬요.
3. **Redeploy**해요.
4. `https://<운영 주소>/api/auth/me`에 `"due_store":true`가 보이면 연결된 거예요. 예전에 정한 마감일은 저절로 옮겨지지 않으니, 노선도에서 한 번 다시 저장해요.

저장하는 값은 저장소 이름, 마감일, 비공개 저장소인지 여부뿐이에요.

## PR 알림 설정 (선택)

GitHub App 방식이고 위의 Redis를 연결했을 때 쓸 수 있어요. 둘 다 있으면 세 단계면 돼요.

1. 비밀값 3개를 만들어요. 화면에만 나오고 저장되지 않아요.

   ```bash
   npm install
   node tools/make-push-keys.mjs
   ```

2. Vercel → Settings → Environment Variables(**Production**)에 `VAPID_PUBLIC_KEY` · `VAPID_PRIVATE_KEY` · `GITHUB_WEBHOOK_SECRET`을 넣고 **Redeploy**해요.
3. GitHub App 설정(https://github.com/settings/apps → 앱 → Edit)
   - **General → Webhook:** **Active** 켬, **Webhook URL**은 서비스 주소 + `/api/webhook`, **Secret**은 `GITHUB_WEBHOOK_SECRET`과 같은 값. **Save changes**
   - **Permissions & events → Subscribe to events:** **Pull request**와 **Pull request review**에 체크하고 **Save changes**. Pull requests 읽기 권한이 있어야 보여요

앱 설정의 **Advanced → Recent Deliveries**에서 신호가 200으로 끝났는지 볼 수 있어요. 401이면 Secret이 서로 다르고, 404면 환경변수가 빠졌거나 다시 배포하지 않은 거예요.

- 저장하는 값: GitHub 사용자 번호, 저장소 번호, 브라우저의 알림 주소와 암호화 열쇠, PR 번호마다 승인 · 닫힘 여부와 알림을 보낸 브라우저. 알림을 끄거나 탭을 닫거나 로그아웃하면 지우고, 30일 동안 열지 않으면 저절로 사라져요.
- 알림 내용은 암호화해서 보내고, 비공개 저장소의 PR 제목은 넣지 않아요.
- VAPID 열쇠를 바꾸면 예전 알림은 끊기고, 각자 노선도를 다시 열 때 새로 이어져요.

## 서비스 주소 바꾸기

코드에는 운영 주소가 들어 있지 않아요. 로그인 콜백 주소와 로그인을 켤 주소는 모두 `APP_BASE_URL` 하나에서 정해져요.

1. Vercel 프로젝트 → Settings → Domains에서 새 주소를 추가해요.
2. Vercel 환경변수 `APP_BASE_URL`을 새 주소로 바꿔요 (끝에 `/` 없이, 예: `https://<새 주소>`). 변수 이름은 그대로예요.
3. GitHub OAuth App의 **Homepage URL**과 **Authorization callback URL**을 새 주소 기준으로 바꿔요. 콜백 경로는 그대로 `/api/auth/callback`이에요.
4. PR 알림을 쓰면 GitHub App의 **Webhook URL**도 새 주소로 바꿔요.
5. 다시 배포(Redeploy)해요.

- 로그인은 `APP_BASE_URL`과 같은 주소에서만 켜져요. 예전 주소로 들어오면 로그인 없이 공개 저장소만 볼 수 있어서, Vercel에서 예전 주소를 새 주소로 넘기는(Redirect) 설정을 해 두면 좋아요.
- 로그인 쿠키와 브라우저 저장값(최근 저장소, 마감일 등)은 주소마다 따로라서, 새 주소에서는 한 번 다시 로그인해야 하고 저장값은 비어 있어요.

## 예시 노선도 페이지 만들기

```bash
node tools/build-example.mjs [출력 경로] --home=https://<서비스 주소>/
```

예시 데이터로 그린 노선도를 HTML 파일 하나로 만들어요 (GitHub 조회 · 로그인 서버 없음). 로고와 「내 저장소로 보기」는 `--home`(없으면 환경변수 `APP_BASE_URL`) 주소로 이동해요. 기본 출력 위치는 `dist/issuro-example.html`이고, `dist/`는 git에서 빠져 있어요.

## 보안 정리

- 마감일은 저장할 때마다 GitHub에 쓰기 권한이 있는지 물어보고 저장해요. 비공개 저장소의 마감일은 볼 권한이 없는 사람에게 「저장한 적 없음」과 똑같이 답해요.
- Client Secret과 Access · Refresh Token은 서버에만 있어요. 토큰은 iron-session으로 암호화한 `HttpOnly` · `Secure` · `SameSite=Strict` 쿠키에 담겨서 브라우저 JavaScript가 읽을 수 없어요.
- 로그인할 때 `state`와 PKCE(S256)를 확인하고, 돌아갈 주소는 이 사이트의 첫 화면과 `repo` · `due` 값만 허용해요.
- 서버가 대신 부르는 GitHub 주소는 `api/github/[kind].js`에 정해 둔 열 가지(이슈 · 최근 변경 · 브랜치 · PR 개수 · 내 저장소 · 내 공개 저장소 · 내 조직 · 조직 저장소 · 연결한 곳 · 연결한 저장소)뿐이고, owner · repo · 조직 이름 · 연결 번호 · page 값을 검사해요. 다른 사이트에서 보낸 요청은 거절해요.
- Refresh Token은 한 번만 쓸 수 있어서, 같은 브라우저의 요청은 한 번에 하나씩 보내고, 그래도 겹치면 새 쿠키로 한 번 더 시도해요.
- 인증 관련 응답은 모두 `Cache-Control: no-store`예요. 화면 데이터 캐시는 계정별로 따로 보관해요.
- 로그인한 사람의 저장소 · 조직 목록(비공개 멤버십 조직 이름 포함)은 그 탭에만 잠깐 두고, 로그아웃하거나 로그인이 만료되면 지워요.
- 화면에 넣는 GitHub 데이터(이슈 제목, 저장소 설명, 조직 이름 등)는 HTML이 아닌 글자로만 넣고, 프로필 사진은 GitHub 사진 주소만 받아요.

## License

Copyright © 2026 Jung Ju Hee. **All Rights Reserved.**

자세한 저작권 및 이용 조건은 [LICENSE](./LICENSE) 파일을 참고해 주세요.
