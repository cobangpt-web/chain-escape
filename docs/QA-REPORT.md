# 《연쇄 탈옥》 세로 슬라이스 QA 보고서

검증일: 2026-08-12

이번 후속 작업에서 서버 권위 체인 계약과 HMAC envelope 테스트를 추가했다. 이 모듈은 브라우저 번들에 연결하지 않고, 배포 서버가 사용할 검증 경계로 유지한다.

## 자동 검증

- `npm audit --audit-level=moderate`: 취약점 0건
- `npm run typecheck`: 통과
- `npm test`: 4개 파일, 52개 테스트 통과
- `npm run lint`: 오류·경고 0건
- `npm run build`: 프로덕션 빌드 통과
- 메인 번들: 253.44KB / gzip 78.73KB

## 브라우저 검증

| 흐름 | 결과 |
|---|---|
| 이름 입력 → 브리핑 → 카운트다운 → 20초 실패 | 통과 |
| 실패 후 한 칸 수정 → 공유 링크 생성 | 통과 |
| 공유 링크 재진입 → 수정·도전 번호·직전 유령 복원 | 통과 |
| 검증된 2턴 체인 → 결과 화면 → 전체 연쇄 리플레이 | 통과 |
| 손상된 Base64와 결과 위조 payload 거부 | 통과 |
| 50ms 간격 D키 down/up 320회 → 20초 정상 종료 | 통과, 콘솔 오류·경고 0건 |
| 공유 URL의 기존 query·fragment 제거 | 통과 (`c`만 유지) |
| 몽타주 08.73초 일시정지 → 재생 | 08.77초 유지 후 09.57초부터 연속 재생, 접근 가능한 버튼 이름 확인 |
| 방제 입력 → 방 생성 → `도전 대기` 화면 → 브라우저 새로고침 복원 | 통과, 방 제목·방 코드·상태 유지 |
| 데스크톱, 390×844 세로 모바일, 844×390 가로 모바일 | 통과 |
| 키보드 조작, 터치 버튼, Skip Link, focus 표시 | 통과 |
| 핵심 경로 콘솔 오류 | 0건 |

검증 이미지:

- `output/home-desktop.png`
- `output/home-mobile.png`
- `output/home-landscape-fixed.png`
- `output/game-mobile.png`
- `output/briefing-chain.png`
- `output/montage-desktop.png`

## Lighthouse production preview

| 영역 | 점수 |
|---|---:|
| Performance | 100 |
| Accessibility | 100 |
| Best Practices | 100 |
| SEO | 91 |

측정값: observed FCP 369ms, observed LCP 369ms, CLS 0, TBT 0ms. SEO 감점 원인이던 `robots.txt`는 측정 후 추가했다.

## 보안 범위

URL은 신뢰하지 않는 입력으로 처리한다. 버전, ID, 레벨, 이름, 도전 수, 틱, 입력 마스크·순서, 편집 슬롯, 편집 방향과 완료 상태를 제한하며, 디코딩 뒤 입력을 다시 시뮬레이션해 주장한 사망 수·시간·성공 여부와 일치하는지 확인한다. 공유 URL은 현재 주소의 기존 query와 fragment를 버리고 체인 payload `c`만 전달한다.

이 검증은 친선·비랭크 URL 체인용이다. 클라이언트만으로는 수신자가 마지막 편집을 바꾼 뒤 다시 인코딩하는 행위를 인증할 수 없다. 공식 순위표나 공개 방을 도입할 때는 서버가 불변 체인을 저장하고 canonical append를 검증하거나 payload를 서명해야 한다.

## Quality Score

| 차원 | 점수 | 근거 |
|---|---:|---|
| Correctness | 100 | 46/46 테스트와 브라우저 핵심 흐름·연타 회귀 통과 |
| Security | 82 | 의존성 취약점 0, bounded decoder·replay integrity·공유 URL 정리; 서버 인증은 MVP 제외 |
| Performance | 100 | production Lighthouse 100, gzip JS 78.62KB |
| Coverage | 88 | 게임 모델·편집·체인·악성 payload·리플레이 핵심 분기 테스트. UI 정적 단위 테스트는 없음 |
| Consistency | 100 | 타입·린트 오류 0, 빌드 통과 |
| **Independent readiness** | **92/100** | WARNING — 비공개·비랭크 MVP GO, 공개 랭킹 NO-GO |

## 잔여 비차단 항목

- `App.tsx`는 700줄 이상이라 다음 기능 확장 전에 화면별 컴포넌트로 분리하는 편이 유지보수에 좋다.
- 서버 없는 친선 링크는 마지막 편집의 악의적 변조를 인증하지 못한다. 공개 랭킹 출시 전 서버 canonical append 또는 HMAC 서명이 필수다.
- Web Share API와 클립보드 거부 시 브라우저 prompt 폴백을 사용한다.
- Safari와 Firefox 실기기 검증은 배포 후보 단계에서 추가한다.
