# 서버 권위 체인 계약

현재 클라이언트 MVP는 URL payload만으로 친선 체인을 전달한다. 공개 방이나 공식 순위표를 열 때는 클라이언트가 마지막 편집을 바꿔 다시 인코딩할 수 없도록 서버가 체인의 권위자가 되어야 한다.

## 권장 흐름

1. 서버가 빈 체인을 `signChain`으로 서명한다.
2. 클라이언트가 20초 도전 결과와 한 건의 편집을 `POST /chains/:id/attempts`로 보낸다.
3. 서비스가 `appendVerifiedAttempt`로 부모 리비전의 결정론적 리플레이와 새 시도를 검증한다.
4. 저장소가 새 canonical payload와 서명을 하나의 트랜잭션으로 저장한다.
5. 서버는 `{ v, payload, signature }` envelope만 반환한다.
6. 클라이언트는 `verifySignedChainEnvelope`로 화면에 표시하기 전 응답을 검증한다.

## 보안 규칙

- HMAC 비밀키는 서버 환경 변수 또는 secret manager에만 둔다. 브라우저 번들에 포함하면 안 된다.
- 부모 envelope의 서명과 체인 리플레이를 먼저 검증한다.
- append는 부모 체인의 현재 길이와 한 번에 한 시도만 허용한다.
- 저장 시 `chain_id + revision`에 unique 제약을 걸고, 부모 revision 확인과 append를 한 트랜잭션에서 처리한다.
- 공개 랭킹은 `completed === true`이고 서버가 발급한 envelope인 체인만 집계한다.

구현된 순수 검증·서명 모듈은 [`src/game/authority.ts`](../src/game/authority.ts)와 테스트 [`src/game/authority.test.ts`](../src/game/authority.test.ts)에 있다. HTTP 라우터와 영속 저장소는 배포 환경을 정한 뒤 이 계약 위에 얹는다.
