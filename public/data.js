// 画面と API（functions/api/fortune.js）で共有する選択肢データ。
// ID を変えると両方に反映されます。

export const CATEGORIES = [
  {
    id: 'love', emoji: '💘', label: '恋愛', desc: '片思い・復縁・出会い',
    worries: [
      { id: 'crush', label: '片思いが実るか知りたい' },
      { id: 'reunion', label: '元恋人と復縁したい' },
      { id: 'meet', label: 'いい出会いがほしい' },
      { id: 'rut', label: '恋人との関係がマンネリ気味' },
    ],
  },
  {
    id: 'work', emoji: '💼', label: '仕事・バイト', desc: '職場・転職・やる気',
    worries: [
      { id: 'people', label: '職場の人間関係がしんどい' },
      { id: 'change', label: '転職・バイト替えを迷ってる' },
      { id: 'motivation', label: 'やる気が出ない' },
      { id: 'praise', label: 'もっと評価されたい' },
    ],
  },
  {
    id: 'friends', emoji: '🤝', label: '人間関係', desc: '友達・家族・SNS',
    worries: [
      { id: 'friend', label: '友達とギクシャクしてる' },
      { id: 'family', label: '家族とうまくいかない' },
      { id: 'sns', label: 'SNS疲れしてる' },
      { id: 'newplace', label: '新しい環境になじめない' },
    ],
  },
  {
    id: 'money', emoji: '💰', label: 'お金', desc: '金運・節約・推し活資金',
    worries: [
      { id: 'luck', label: '金運を爆上げしたい' },
      { id: 'save', label: '貯金ができない' },
      { id: 'oshi', label: '推し活資金がピンチ' },
      { id: 'bonus', label: '臨時収入がほしい' },
    ],
  },
  {
    id: 'study', emoji: '📚', label: '勉強・夢', desc: '試験・資格・将来',
    worries: [
      { id: 'exam', label: 'テスト・試験に受かりたい' },
      { id: 'future', label: '将来の夢が決まらない' },
      { id: 'focus', label: '勉強に集中できない' },
      { id: 'skill', label: '資格・スキルを身につけたい' },
    ],
  },
  {
    id: 'beauty', emoji: '💅', label: '美容・健康', desc: 'ダイエット・肌・メンタル',
    worries: [
      { id: 'diet', label: 'ダイエットを成功させたい' },
      { id: 'skin', label: '肌の調子を整えたい' },
      { id: 'mental', label: 'メンタルがお疲れ気味' },
      { id: 'glowup', label: '垢抜けたい' },
    ],
  },
];

export const GALS = [
  { id: 'anego', emoji: '👑', name: '頼れる姉御系ギャル', catch: '喝と包容でドーンと背中押す',
    sample: '「大丈夫、アンタならいける。ほら、背筋伸ばしな？」' },
  { id: 'paripi', emoji: '🔥', name: '爆上げパリピ系', catch: 'とにかく全肯定でブチアゲ',
    sample: '「え、それ最強じゃん！？今日のアンタ優勝しかないって〜！🔥」' },
  { id: 'amayakashi', emoji: '🧸', name: '甘やかしてくれる系', catch: 'とことん褒めて甘やかす',
    sample: '「えらすぎ〜！がんばってるの知ってるよ？よしよし🧸」' },
  { id: 'cool', emoji: '❄️', name: 'クール系ギャル', catch: '淡々と的確、でも実は優しい',
    sample: '「…ん、いいじゃん。やること決まってるなら、あとはやるだけ」' },
  { id: 'kogal', emoji: '🌺', name: 'コギャル系', catch: '平成ルーズソックス魂でチョベリグ',
    sample: '「ちょ、マジでチョベリグな予感〜！MK5（マジで決める5秒前）っしょ！」' },
];
