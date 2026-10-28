// The game-sharing page's words, in the guide's 13 languages. zh-TW is read by
// the owner; the others are machine-written and wait for a native read.
// Each list says exactly what collector.rs and sanitize.rs send: change both
// together, and bump CONSENT_VERSION in collector.rs so players are asked again.

import type { GuideLanguage } from "../setup/strings";

export interface SharingStrings {
  title: string;
  lead: string;
  sentHeading: string;
  sent: string[];
  neverHeading: string;
  never: string[];
  how: string;
  stop: string;
  yes: string;
  no: string;
  /** Shown instead of the buttons once the player shares. */
  sharing: string;
  close: string;
}

export const SHARING_STRINGS: Record<GuideLanguage, SharingStrings> = {
  en: {
    title: "Share your Mayhem games?",
    lead: "Each game you share makes wasfun.lol's grades better for everyone. Nothing is sent until you say yes.",
    sentHeading: "What is sent, after each game",
    sent: [
      "A scrambled code per game, so a game counts once",
      "The patch, the game's length and which team won",
      "For all ten players, without names: champion, augments, items, kills, deaths, assists and damage",
      "The augment cards the overlay read on your screen, your rerolls, and the card you took",
    ],
    neverHeading: "What is never sent",
    never: [
      "Your name or Riot ID, or anyone else's",
      "Chat, screenshots, or anything outside the game's match history",
    ],
    how: "After a game ends, the overlay reads your own recent games from the League client. It never reads during a game, never looks up other players, and sends at most 40 games a day.",
    stop: "Stop any time: tray icon › Share my Mayhem games.",
    yes: "Share my games",
    no: "No thanks",
    sharing: "You are sharing your Mayhem games. Thank you!",
    close: "Close",
  },
  "zh-TW": {
    title: "要分享你的大混戰對戰嗎？",
    lead: "你分享的每一場對戰，都會讓 wasfun.lol 的評級對所有人更準。你同意之前，什麼都不會送出。",
    sentHeading: "每場結束後送出的內容",
    sent: [
      "每場對戰一組打亂的代碼，讓同一場只算一次",
      "版本、對戰時間長度、哪一隊獲勝",
      "十位玩家（不含名稱）的英雄、增幅裝置、裝備、擊殺、死亡、助攻與傷害",
      "覆蓋層在你畫面上讀到的增幅裝置卡片、你的重骰，以及你選的那張",
    ],
    neverHeading: "絕不送出的內容",
    never: [
      "你或任何人的名稱、Riot ID",
      "聊天、截圖，或對戰紀錄以外的任何資料",
    ],
    how: "對戰結束後，覆蓋層從英雄聯盟用戶端讀取你自己最近的對戰。遊戲中絕不讀取，也不查詢其他玩家，每天最多送出 40 場。",
    stop: "隨時可以停止：系統匣圖示 › Share my Mayhem games。",
    yes: "分享我的對戰",
    no: "不用了",
    sharing: "你正在分享大混戰對戰，謝謝你！",
    close: "關閉",
  },
  "zh-CN": {
    title: "要分享你的大乱斗对局吗？",
    lead: "你分享的每一局，都会让 wasfun.lol 的评级对所有人更准。你同意之前，什么都不会发送。",
    sentHeading: "每局结束后发送的内容",
    sent: [
      "每局一个打乱的代码，让同一局只算一次",
      "版本、对局时长、哪一队获胜",
      "十位玩家（不含名称）的英雄、强化符文、装备、击杀、死亡、助攻与伤害",
      "覆盖层在你屏幕上读到的强化符文卡片、你的重随，以及你选的那张",
    ],
    neverHeading: "绝不发送的内容",
    never: [
      "你或任何人的名称、Riot ID",
      "聊天、截图，或对局记录以外的任何数据",
    ],
    how: "对局结束后，覆盖层从英雄联盟客户端读取你自己最近的对局。游戏中绝不读取，也不查询其他玩家，每天最多发送 40 局。",
    stop: "随时可以停止：托盘图标 › Share my Mayhem games。",
    yes: "分享我的对局",
    no: "不用了",
    sharing: "你正在分享大乱斗对局，谢谢你！",
    close: "关闭",
  },
  ja: {
    title: "Mayhem の試合を共有しますか？",
    lead: "共有された試合ごとに、wasfun.lol のグレードはみんなにとってより正確になります。同意するまで何も送信されません。",
    sentHeading: "試合後に送信される内容",
    sent: [
      "試合ごとの暗号化されたコード（同じ試合を一度だけ数えるため）",
      "パッチ、試合時間、勝ったチーム",
      "10 人全員の（名前なしの）チャンピオン、オーグメント、アイテム、キル、デス、アシスト、ダメージ",
      "オーバーレイが画面から読み取ったオーグメントのカード、リロール、選んだカード",
    ],
    neverHeading: "送信されない内容",
    never: [
      "あなたや他の人の名前、Riot ID",
      "チャット、スクリーンショット、試合履歴以外のデータ",
    ],
    how: "試合が終わると、オーバーレイは League クライアントからあなた自身の最近の試合を読み取ります。試合中は読み取らず、他のプレイヤーも調べません。送信は 1 日 40 試合までです。",
    stop: "いつでも停止できます：トレイアイコン › Share my Mayhem games。",
    yes: "試合を共有する",
    no: "共有しない",
    sharing: "Mayhem の試合を共有しています。ありがとうございます！",
    close: "閉じる",
  },
  ko: {
    title: "아수라장 게임을 공유할까요?",
    lead: "공유한 게임 하나하나가 모두를 위해 wasfun.lol의 등급을 더 정확하게 만듭니다. 동의하기 전에는 아무것도 보내지 않습니다.",
    sentHeading: "게임이 끝난 뒤 보내는 내용",
    sent: [
      "게임마다 알아볼 수 없게 바꾼 코드(같은 게임을 한 번만 세기 위해)",
      "패치, 게임 시간, 이긴 팀",
      "10명 모두의(이름 없이) 챔피언, 증강, 아이템, 킬, 데스, 어시스트, 피해량",
      "오버레이가 화면에서 읽은 증강 카드, 새로고침, 고른 카드",
    ],
    neverHeading: "절대 보내지 않는 내용",
    never: [
      "나나 다른 사람의 이름, Riot ID",
      "채팅, 스크린샷, 게임 기록 밖의 모든 데이터",
    ],
    how: "게임이 끝나면 오버레이가 League 클라이언트에서 내 최근 게임을 읽습니다. 게임 중에는 읽지 않고, 다른 플레이어를 조회하지 않으며, 하루 최대 40게임만 보냅니다.",
    stop: "언제든 멈출 수 있습니다: 트레이 아이콘 › Share my Mayhem games.",
    yes: "내 게임 공유",
    no: "괜찮습니다",
    sharing: "아수라장 게임을 공유하고 있습니다. 감사합니다!",
    close: "닫기",
  },
  es: {
    title: "¿Compartir tus partidas de ARAM: Caos?",
    lead: "Cada partida que compartes mejora las calificaciones de wasfun.lol para todos. No se envía nada hasta que digas que sí.",
    sentHeading: "Qué se envía después de cada partida",
    sent: [
      "Un código cifrado por partida, para que cada partida cuente una sola vez",
      "El parche, la duración de la partida y qué equipo ganó",
      "De los diez jugadores, sin nombres: campeón, aumentos, objetos, asesinatos, muertes, asistencias y daño",
      "Las cartas de aumento que la superposición leyó en tu pantalla, tus cambios de cartas y la carta que elegiste",
    ],
    neverHeading: "Qué nunca se envía",
    never: [
      "Tu nombre o Riot ID, ni los de nadie más",
      "El chat, capturas de pantalla o cualquier dato fuera del historial de partidas",
    ],
    how: "Cuando termina una partida, la superposición lee tus propias partidas recientes desde el cliente de League. Nunca lee durante una partida, nunca busca a otros jugadores y envía como máximo 40 partidas al día.",
    stop: "Puedes parar cuando quieras: icono de la bandeja › Share my Mayhem games.",
    yes: "Compartir mis partidas",
    no: "No, gracias",
    sharing: "Estás compartiendo tus partidas de ARAM: Caos. ¡Gracias!",
    close: "Cerrar",
  },
  "pt-BR": {
    title: "Compartilhar suas partidas de ARAM: Desordem?",
    lead: "Cada partida que você compartilha deixa as notas do wasfun.lol melhores para todos. Nada é enviado até você dizer sim.",
    sentHeading: "O que é enviado depois de cada partida",
    sent: [
      "Um código embaralhado por partida, para que cada partida conte uma vez só",
      "O patch, a duração da partida e qual time venceu",
      "Dos dez jogadores, sem nomes: campeão, aprimoramentos, itens, abates, mortes, assistências e dano",
      "As cartas de aprimoramento que a sobreposição leu na sua tela, suas trocas de cartas e a carta que você escolheu",
    ],
    neverHeading: "O que nunca é enviado",
    never: [
      "Seu nome ou Riot ID, nem os de ninguém",
      "Chat, capturas de tela ou qualquer dado fora do histórico de partidas",
    ],
    how: "Quando uma partida termina, a sobreposição lê suas próprias partidas recentes no cliente do League. Ela nunca lê durante a partida, nunca procura outros jogadores e envia no máximo 40 partidas por dia.",
    stop: "Pare quando quiser: ícone da bandeja › Share my Mayhem games.",
    yes: "Compartilhar minhas partidas",
    no: "Não, obrigado",
    sharing: "Você está compartilhando suas partidas de ARAM: Desordem. Obrigado!",
    close: "Fechar",
  },
  de: {
    title: "Deine ARAM: Chaos-Spiele teilen?",
    lead: "Jedes Spiel, das du teilst, macht die Bewertungen von wasfun.lol für alle besser. Nichts wird gesendet, bevor du zustimmst.",
    sentHeading: "Was nach jedem Spiel gesendet wird",
    sent: [
      "Ein verschlüsselter Code pro Spiel, damit jedes Spiel nur einmal zählt",
      "Der Patch, die Spieldauer und welches Team gewonnen hat",
      "Für alle zehn Spieler, ohne Namen: Champion, Augmentierungen, Gegenstände, Kills, Tode, Assists und Schaden",
      "Die Augment-Karten, die das Overlay auf deinem Bildschirm gelesen hat, deine Neuwürfe und die Karte, die du genommen hast",
    ],
    neverHeading: "Was nie gesendet wird",
    never: [
      "Dein Name oder deine Riot ID, oder die von anderen",
      "Chat, Screenshots oder alles außerhalb des Spielverlaufs",
    ],
    how: "Nach einem Spiel liest das Overlay deine eigenen letzten Spiele aus dem League-Client. Es liest nie während eines Spiels, sucht nie nach anderen Spielern und sendet höchstens 40 Spiele pro Tag.",
    stop: "Jederzeit beenden: Tray-Symbol › Share my Mayhem games.",
    yes: "Meine Spiele teilen",
    no: "Nein, danke",
    sharing: "Du teilst deine ARAM: Chaos-Spiele. Danke!",
    close: "Schließen",
  },
  fr: {
    title: "Partager tes parties Mayhem ?",
    lead: "Chaque partie que tu partages améliore les notes de wasfun.lol pour tout le monde. Rien n'est envoyé tant que tu n'as pas dit oui.",
    sentHeading: "Ce qui est envoyé après chaque partie",
    sent: [
      "Un code brouillé par partie, pour qu'une partie ne compte qu'une fois",
      "Le patch, la durée de la partie et l'équipe gagnante",
      "Pour les dix joueurs, sans noms : champion, augments, objets, éliminations, morts, assistances et dégâts",
      "Les cartes d'augment que l'overlay a lues sur ton écran, tes relances et la carte que tu as prise",
    ],
    neverHeading: "Ce qui n'est jamais envoyé",
    never: [
      "Ton nom ou ton Riot ID, ni ceux des autres",
      "Le chat, les captures d'écran ou tout ce qui sort de l'historique des parties",
    ],
    how: "Après une partie, l'overlay lit tes propres parties récentes dans le client League. Il ne lit jamais pendant une partie, ne cherche jamais d'autres joueurs et envoie au plus 40 parties par jour.",
    stop: "Arrête quand tu veux : icône de la barre des tâches › Share my Mayhem games.",
    yes: "Partager mes parties",
    no: "Non merci",
    sharing: "Tu partages tes parties Mayhem. Merci !",
    close: "Fermer",
  },
  ru: {
    title: "Делиться своими играми Mayhem?",
    lead: "Каждая игра, которой вы делитесь, делает оценки wasfun.lol точнее для всех. Ничего не отправляется, пока вы не согласитесь.",
    sentHeading: "Что отправляется после каждой игры",
    sent: [
      "Зашифрованный код игры, чтобы каждая игра учитывалась один раз",
      "Патч, длительность игры и победившая команда",
      "Для всех десяти игроков, без имён: чемпион, усиления, предметы, убийства, смерти, помощь и урон",
      "Карточки усилений, которые оверлей считал с вашего экрана, ваши перебросы и выбранная карточка",
    ],
    neverHeading: "Что никогда не отправляется",
    never: [
      "Ваше имя или Riot ID, а также чужие",
      "Чат, снимки экрана и всё, что не входит в историю матчей",
    ],
    how: "После игры оверлей считывает ваши недавние игры из клиента League. Он никогда не читает во время игры, не ищет других игроков и отправляет не больше 40 игр в день.",
    stop: "Остановить можно в любой момент: значок в трее › Share my Mayhem games.",
    yes: "Делиться играми",
    no: "Нет, спасибо",
    sharing: "Вы делитесь своими играми Mayhem. Спасибо!",
    close: "Закрыть",
  },
  vi: {
    title: "Chia sẻ các trận Mayhem của bạn?",
    lead: "Mỗi trận bạn chia sẻ giúp điểm đánh giá của wasfun.lol chính xác hơn cho mọi người. Không có gì được gửi cho đến khi bạn đồng ý.",
    sentHeading: "Những gì được gửi sau mỗi trận",
    sent: [
      "Một mã đã xáo trộn cho mỗi trận, để mỗi trận chỉ được tính một lần",
      "Phiên bản, thời lượng trận và đội thắng",
      "Của cả mười người chơi, không kèm tên: tướng, augment, trang bị, hạ gục, chết, hỗ trợ và sát thương",
      "Các thẻ augment mà lớp phủ đọc được trên màn hình của bạn, các lần đổi thẻ và thẻ bạn đã chọn",
    ],
    neverHeading: "Những gì không bao giờ được gửi",
    never: [
      "Tên hoặc Riot ID của bạn hay của bất kỳ ai",
      "Trò chuyện, ảnh chụp màn hình hoặc bất cứ thứ gì ngoài lịch sử đấu",
    ],
    how: "Sau khi trận kết thúc, lớp phủ đọc các trận gần đây của chính bạn từ client League. Nó không bao giờ đọc trong trận, không bao giờ tra cứu người chơi khác và gửi tối đa 40 trận mỗi ngày.",
    stop: "Dừng bất cứ lúc nào: biểu tượng khay hệ thống › Share my Mayhem games.",
    yes: "Chia sẻ trận của tôi",
    no: "Không, cảm ơn",
    sharing: "Bạn đang chia sẻ các trận Mayhem. Cảm ơn bạn!",
    close: "Đóng",
  },
  tr: {
    title: "Mayhem oyunlarını paylaşmak ister misin?",
    lead: "Paylaştığın her oyun, wasfun.lol notlarını herkes için daha iyi yapar. Sen evet diyene kadar hiçbir şey gönderilmez.",
    sentHeading: "Her oyundan sonra gönderilenler",
    sent: [
      "Her oyun için karıştırılmış bir kod, böylece bir oyun yalnızca bir kez sayılır",
      "Yama, oyunun süresi ve hangi takımın kazandığı",
      "On oyuncunun hepsi için, isimler olmadan: şampiyon, güçlendirmeler, eşyalar, öldürmeler, ölümler, asistler ve hasar",
      "Katmanın ekranında okuduğu güçlendirme kartları, kart yenilemelerin ve aldığın kart",
    ],
    neverHeading: "Asla gönderilmeyenler",
    never: [
      "Senin ya da başkasının adı veya Riot ID'si",
      "Sohbet, ekran görüntüleri ya da maç geçmişi dışındaki her şey",
    ],
    how: "Bir oyun bittiğinde katman, League istemcisinden kendi son oyunlarını okur. Oyun sırasında asla okumaz, başka oyuncuları asla aramaz ve günde en fazla 40 oyun gönderir.",
    stop: "İstediğin zaman durdur: sistem tepsisi simgesi › Share my Mayhem games.",
    yes: "Oyunlarımı paylaş",
    no: "Hayır, teşekkürler",
    sharing: "Mayhem oyunlarını paylaşıyorsun. Teşekkürler!",
    close: "Kapat",
  },
  pl: {
    title: "Udostępniać swoje gry ARAM: Chaos?",
    lead: "Każda udostępniona gra sprawia, że oceny wasfun.lol są lepsze dla wszystkich. Nic nie zostanie wysłane, dopóki się nie zgodzisz.",
    sentHeading: "Co jest wysyłane po każdej grze",
    sent: [
      "Zaszyfrowany kod gry, żeby każda gra liczyła się raz",
      "Patch, czas trwania gry i zwycięska drużyna",
      "Dla wszystkich dziesięciu graczy, bez nazw: bohater, wzmocnienia, przedmioty, zabójstwa, zgony, asysty i obrażenia",
      "Karty wzmocnień, które nakładka odczytała z twojego ekranu, twoje przelosowania i wybrana karta",
    ],
    neverHeading: "Co nigdy nie jest wysyłane",
    never: [
      "Twoja nazwa ani Riot ID, ani nikogo innego",
      "Czat, zrzuty ekranu ani nic spoza historii gier",
    ],
    how: "Po zakończeniu gry nakładka odczytuje twoje ostatnie gry z klienta League. Nigdy nie czyta w trakcie gry, nigdy nie wyszukuje innych graczy i wysyła najwyżej 40 gier dziennie.",
    stop: "Zatrzymaj w każdej chwili: ikona w zasobniku › Share my Mayhem games.",
    yes: "Udostępniaj moje gry",
    no: "Nie, dziękuję",
    sharing: "Udostępniasz swoje gry ARAM: Chaos. Dziękujemy!",
    close: "Zamknij",
  },
};
