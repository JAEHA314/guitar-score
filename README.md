# 기타 악보

개인용 기타 악보 앱. 코드·TAB(기타/베이스/우쿨렐레)·보컬 멜로디 입력, 키 변경, 자동 스크롤, 오프라인 지원.

- **웹/아이패드**: 저장소 루트가 그대로 웹 앱입니다. Cloudflare Pages / Netlify 에 이 저장소를 연결(빌드 명령 없음, 출력 폴더 `/`)하면 푸시마다 자동 배포됩니다. 아이패드 Safari → 공유 → 홈 화면에 추가.
- **맥 데스크톱 앱**: `desktop/` 폴더. Node.js 설치 후
  ```
  cd desktop
  npm install
  npm start        # 바로 실행
  npm run build    # dist/ 안에 기타악보.app 생성
  ```
  처음 열 때 경고가 나오면 우클릭 → 열기. "손상됨"이면 `xattr -cr /Applications/기타악보.app`.

## 개발 메모
- 악보 문법: `[C]가사`, `<E4>` 멜로디 음, `[Verse]`, `{soc}..{eoc}`, `{sot: 이름}..{eot}` (TAB)
- 코드 로직 테스트: `node test-music.js`
- 웹 앱을 고친 뒤 기기에 반영하려면 `sw.js` 의 `CACHE` 숫자를 올립니다.
- 곡 데이터는 기기(도메인)별로 따로 저장됩니다. 옮기려면 목록 화면 ⋯ → 전체 백업.
