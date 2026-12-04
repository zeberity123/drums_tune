// The interface in English, Korean and Japanese. English is the key; the other languages are
// looked up by it, so a string without a translation shows in English. The language follows the
// phone's unless a choice is saved.
export const LANGUAGES = ['en', 'ko', 'ja'];
export const LANGUAGE_NAMES = {en: 'EN', ko: '한국어', ja: '日本語'};

const DICT = {
  ko: {
    // header
    'Language': '언어', 'Theme': '테마', 'Theme: dark or light': '테마: 다크 / 라이트',
    // kit
    'Drums of the kit': '드럼 세트', 'Kit': '세트', 'Done': '완료', 'Add': '추가', 'Drum': '드럼', 'Size': '크기', 'Remove {drum}': '{drum} 삭제',
    'Kick': '킥', 'Snare': '스네어', 'Tom': '탐', 'Floor tom': '플로어 탐', 'Floor': '플로어',
    'A kit holds up to {n} drums.': '세트에는 드럼을 {n}개까지 넣을 수 있어요.', 'Add a drum to the kit first.': '먼저 세트에 드럼을 추가하세요.',
    // meter
    'Listen only near the target': '목표 근처의 소리만 듣기', 'Filter': '필터', 'Filter · {hz} Hz': '필터 · {hz} Hz',
    'low': '낮음', 'high': '높음', 'Target {hz} Hz': '목표 {hz} Hz',
    'Press Listen, then tap the drum.': '듣기를 누르고 드럼을 두드리세요.',
    'Tap the head lightly, an inch from the lug.': '러그에서 2~3cm 안쪽을 가볍게 두드리세요.',
    'Hit the centre of the head.': '헤드 한가운데를 치세요.',
    'In tune': '맞았어요', 'Tighten · {hz} Hz low': '조이세요 · {hz} Hz 낮음', 'Loosen · {hz} Hz high': '푸세요 · {hz} Hz 높음',
    'No clear pitch. Tap again, closer to the lug.': '음정이 뚜렷하지 않아요. 러그 가까이를 다시 두드리세요.',
    'No clear pitch. Hit the centre again.': '음정이 뚜렷하지 않아요. 가운데를 다시 치세요.',
    'Too loud: tap more lightly or move the phone away.': '소리가 너무 커요. 더 살살 치거나 폰을 조금 떼세요.',
    'Also heard': '함께 들린 음', 'Listen near {hz} Hz': '{hz} Hz 근처만 듣기',
    // heads
    'Head': '헤드', 'Batter head': '타면', 'Resonant head': '울림면', 'Snare side': '스네어 사이드', 'Drum note': '기음', 'Batter': '타면', 'Resonant': '울림면',
    'Lug pitch': '러그 음정', 'both heads free': '양쪽 헤드를 연 채로',
    // lugs
    'Number of lugs': '러그 개수', 'Fewer lugs': '러그 줄이기', 'More lugs': '러그 늘리기', '{n} lugs': '러그 {n}개', 'Clear': '지우기',
    'Lug {n}': '러그 {n}', 'Spread {hz} Hz': '편차 {hz} Hz',
    // set-up
    'Shell': '쉘', 'Maple': '메이플', 'Birch': '버치', 'Oak': '오크',
    'Maple: even highs and mids, warm lows, long sustain. The published tunings are used as they are.': '메이플: 고음과 중음이 고르고 저음이 따뜻하며 서스테인이 깁니다. 공개된 튜닝 값을 그대로 씁니다.',
    'Birch: boosted highs, punchy lows, a short and focused note. Set a semitone higher.': '버치: 고음이 강조되고 저음이 단단하며, 짧고 또렷하게 울립니다. 반음 높게 잡습니다.',
    'Oak: a loud, low note with a quick decay. Set a semitone lower.': '오크: 음량이 크고 기음이 낮으며 빨리 사라집니다. 반음 낮게 잡습니다.',
    'No one publishes tuning numbers for shell woods. The semitone is where this app starts, not a measurement.': '쉘 목재별 튜닝 수치를 공개한 자료는 없습니다. 반음 차이는 이 앱이 제안하는 출발점이지 측정값이 아닙니다.',
    'Tuning': '튜닝', 'Low': '낮게', 'Medium': '중간', 'High': '높게',
    'Low: deep and fat, for rock.': '낮게: 깊고 두툼한 소리. 록에 어울립니다.',
    'Medium: the all-round starting point.': '중간: 어디에나 무난한 출발점입니다.',
    'High: open and singing, for jazz.': '높게: 열려 있고 노래하는 소리. 재즈에 어울립니다.',
    'Sustain of the toms': '탐 서스테인', 'Max': '최대', 'Long': '길게', 'Short': '짧게',
    'Both heads the same: the tom rings longest.': '양쪽 헤드를 같게: 탐이 가장 길게 울립니다.',
    'Resonant head slightly higher: a long, clear note.': '울림면을 살짝 높게: 길고 깨끗한 음.',
    'Resonant head a fourth higher: a controlled note, good for recording.': '울림면을 4도쯤 높게: 정돈된 음. 녹음에 좋습니다.',
    'Resonant head far higher: a short, punchy note.': '울림면을 훨씬 높게: 짧고 펀치 있는 음.',
    'Snare and kick use the head intervals of the published tables.': '스네어와 킥은 공개된 표의 헤드 간격을 그대로 씁니다.',
    'Toms a minor third apart.': '탐 사이 간격: 단3도.', 'Toms a major third apart.': '탐 사이 간격: 장3도.', 'Toms a fourth apart.': '탐 사이 간격: 완전4도.', 'Toms a fifth apart.': '탐 사이 간격: 완전5도.',
    'Targets for this drum': '이 드럼의 목표', 'Target': '목표', 'Lower the target': '목표 낮추기', 'Raise the target': '목표 높이기', 'Reset': '되돌리기', 'yours': '직접 설정',
    'No table is published for this size; the values are carried over from the 14″ snare.': '이 크기는 공개된 표가 없어 14″ 스네어 값에서 옮겨 온 추정치입니다.',
    'Listening': '듣기 설정', 'Sensitivity': '감도', 'Go to the next lug after each tap': '두드릴 때마다 다음 러그로',
    'Lug pitch: lay the drum on a stool or carpet so the other head is muted, and tap lightly an inch from each lug. Drum note: put the drum on its stand, both heads free, and hit the centre.': '러그 음정: 드럼을 의자나 카펫 위에 올려 반대쪽 헤드를 막고, 각 러그에서 2~3cm 안쪽을 가볍게 두드리세요. 기음: 드럼을 스탠드에 걸어 양쪽 헤드를 열어 두고 한가운데를 치세요.',
    'Targets: Tune-Bot Drum-Set Tuning Guide and tuning calculator (Overtone Labs). They are starting points; your ears decide.': '목표 값: Tune-Bot 드럼 세트 튜닝 가이드와 튜닝 계산기(Overtone Labs). 출발점일 뿐, 마지막은 귀로 정하세요.',
    // listen
    'Listen': '듣기', 'Stop': '멈춤', 'Opening the microphone…': '마이크 여는 중…',
    'The microphone is not allowed. Allow it for Drums Tune in the settings.': '마이크 권한이 없습니다. 설정에서 Drums Tune의 마이크를 허용해 주세요.',
    'No microphone was found.': '마이크를 찾지 못했습니다.', 'Could not open the microphone: {error}': '마이크를 열 수 없습니다: {error}',
    'The microphone went away.': '마이크 연결이 끊겼습니다.',
    // new versions
    'Version {version} is out.': '새 버전 {version}이 나왔습니다.', 'Update': '업데이트', 'Later': '나중에',
    'Could not open the download: {error}': '다운로드를 열 수 없습니다: {error}',
  },
  ja: {
    'Language': '言語', 'Theme': 'テーマ', 'Theme: dark or light': 'テーマ：ダーク・ライト',
    'Drums of the kit': 'ドラムセット', 'Kit': 'セット', 'Done': '完了', 'Add': '追加', 'Drum': 'ドラム', 'Size': 'サイズ', 'Remove {drum}': '{drum}を削除',
    'Kick': 'キック', 'Snare': 'スネア', 'Tom': 'タム', 'Floor tom': 'フロアタム', 'Floor': 'フロア',
    'A kit holds up to {n} drums.': 'セットに入れられるドラムは{n}台までです。', 'Add a drum to the kit first.': '先にセットへドラムを追加してください。',
    'Listen only near the target': '目標付近の音だけを聴く', 'Filter': 'フィルター', 'Filter · {hz} Hz': 'フィルター・{hz} Hz',
    'low': '低い', 'high': '高い', 'Target {hz} Hz': '目標 {hz} Hz',
    'Press Listen, then tap the drum.': '「聴く」を押してドラムを叩いてください。',
    'Tap the head lightly, an inch from the lug.': 'ラグから2〜3cm内側を軽く叩いてください。',
    'Hit the centre of the head.': 'ヘッドの中央を叩いてください。',
    'In tune': '合っています', 'Tighten · {hz} Hz low': '締める・{hz} Hz低い', 'Loosen · {hz} Hz high': '緩める・{hz} Hz高い',
    'No clear pitch. Tap again, closer to the lug.': '音程がはっきりしません。ラグの近くをもう一度叩いてください。',
    'No clear pitch. Hit the centre again.': '音程がはっきりしません。中央をもう一度叩いてください。',
    'Too loud: tap more lightly or move the phone away.': '音が大きすぎます。軽く叩くか、スマホを少し離してください。',
    'Also heard': '他に聞こえた音', 'Listen near {hz} Hz': '{hz} Hz付近だけを聴く',
    'Head': 'ヘッド', 'Batter head': '打面', 'Resonant head': '裏面', 'Snare side': 'スネアサイド', 'Drum note': '基音', 'Batter': '打面', 'Resonant': '裏面',
    'Lug pitch': 'ラグの音程', 'both heads free': '両面を開放して',
    'Number of lugs': 'ラグの数', 'Fewer lugs': 'ラグを減らす', 'More lugs': 'ラグを増やす', '{n} lugs': 'ラグ{n}個', 'Clear': '消去',
    'Lug {n}': 'ラグ{n}', 'Spread {hz} Hz': 'ばらつき {hz} Hz',
    'Shell': 'シェル', 'Maple': 'メイプル', 'Birch': 'バーチ', 'Oak': 'オーク',
    'Maple: even highs and mids, warm lows, long sustain. The published tunings are used as they are.': 'メイプル：高音と中音が均等で低音が温かく、サステインが長い。公開されているチューニング値をそのまま使います。',
    'Birch: boosted highs, punchy lows, a short and focused note. Set a semitone higher.': 'バーチ：高音が強く低音にパンチがあり、短くまとまった音。半音高く設定します。',
    'Oak: a loud, low note with a quick decay. Set a semitone lower.': 'オーク：音量が大きく基音が低く、減衰が速い。半音低く設定します。',
    'No one publishes tuning numbers for shell woods. The semitone is where this app starts, not a measurement.': 'シェル材ごとのチューニング数値を公開している資料はありません。半音の差はこのアプリの出発点であり、測定値ではありません。',
    'Tuning': 'チューニング', 'Low': '低め', 'Medium': '中間', 'High': '高め',
    'Low: deep and fat, for rock.': '低め：深く太い音。ロック向き。',
    'Medium: the all-round starting point.': '中間：何にでも合う出発点。',
    'High: open and singing, for jazz.': '高め：開放的でよく歌う音。ジャズ向き。',
    'Sustain of the toms': 'タムのサステイン', 'Max': '最大', 'Long': '長め', 'Short': '短め',
    'Both heads the same: the tom rings longest.': '両面を同じに：タムが最も長く鳴ります。',
    'Resonant head slightly higher: a long, clear note.': '裏面を少し高く：長く澄んだ音。',
    'Resonant head a fourth higher: a controlled note, good for recording.': '裏面を4度ほど高く：まとまった音。録音向き。',
    'Resonant head far higher: a short, punchy note.': '裏面をかなり高く：短くパンチのある音。',
    'Snare and kick use the head intervals of the published tables.': 'スネアとキックは公開されている表のヘッド間隔をそのまま使います。',
    'Toms a minor third apart.': 'タムの間隔：短3度。', 'Toms a major third apart.': 'タムの間隔：長3度。', 'Toms a fourth apart.': 'タムの間隔：完全4度。', 'Toms a fifth apart.': 'タムの間隔：完全5度。',
    'Targets for this drum': 'このドラムの目標', 'Target': '目標', 'Lower the target': '目標を下げる', 'Raise the target': '目標を上げる', 'Reset': '元に戻す', 'yours': '自分で設定',
    'No table is published for this size; the values are carried over from the 14″ snare.': 'このサイズは公開された表がないため、14″スネアの値から移した推定値です。',
    'Listening': '聴き取り', 'Sensitivity': '感度', 'Go to the next lug after each tap': '叩くたびに次のラグへ',
    'Lug pitch: lay the drum on a stool or carpet so the other head is muted, and tap lightly an inch from each lug. Drum note: put the drum on its stand, both heads free, and hit the centre.': 'ラグの音程：ドラムを椅子やカーペットに置いて反対側のヘッドをミュートし、各ラグから2〜3cm内側を軽く叩きます。基音：ドラムをスタンドに付けて両面を開放し、中央を叩きます。',
    'Targets: Tune-Bot Drum-Set Tuning Guide and tuning calculator (Overtone Labs). They are starting points; your ears decide.': '目標値：Tune-Bot ドラムセット・チューニングガイドとチューニング計算機（Overtone Labs）。あくまで出発点で、最後は耳で決めてください。',
    'Listen': '聴く', 'Stop': '停止', 'Opening the microphone…': 'マイクを開いています…',
    'The microphone is not allowed. Allow it for Drums Tune in the settings.': 'マイクが許可されていません。設定でDrums Tuneのマイクを許可してください。',
    'No microphone was found.': 'マイクが見つかりません。', 'Could not open the microphone: {error}': 'マイクを開けません：{error}',
    'The microphone went away.': 'マイクの接続が切れました。',
    'Version {version} is out.': '新しいバージョン {version} があります。', 'Update': '更新', 'Later': '後で',
    'Could not open the download: {error}': 'ダウンロードを開けません：{error}',
  },
};

let language = 'en';

export function setLanguage(code) {
  language = LANGUAGES.includes(code) ? code : 'en';
  document.documentElement.lang = language;
  // What stands in the page: the English text of an element is its key, kept for the next change.
  for (const element of document.querySelectorAll('[data-i18n]')) {
    element.dataset.i18n ||= element.textContent.trim();
    element.textContent = t(element.dataset.i18n);
  }
  for (const element of document.querySelectorAll('[data-i18n-attr]')) {
    for (const attribute of element.dataset.i18nAttr.split(' ')) {
      const slot = `i18nKey${attribute.replace(/[^a-z]/g, '')}`;
      element.dataset[slot] ||= element.getAttribute(attribute);
      element.setAttribute(attribute, t(element.dataset[slot]));
    }
  }
  return language;
}

/** The language of the phone, when the app speaks it. */
export function deviceLanguage() {
  for (const tag of navigator.languages ?? [navigator.language ?? 'en']) {
    const code = String(tag).slice(0, 2).toLowerCase();
    if (LANGUAGES.includes(code)) return code;
  }
  return 'en';
}

/** `key` in the current language, with `{name}` replaced from `values`. */
export function t(key, values) {
  const text = DICT[language]?.[key] ?? key;
  return values ? text.replace(/\{(\w+)\}/g, (whole, name) => values[name] ?? whole) : text;
}
