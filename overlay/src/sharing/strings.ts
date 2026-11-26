// The game-sharing terms' words, in the guide's 13 languages. zh-TW is read by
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
  /** Sharing is a condition of use: no switch, uninstall to stop. */
  required: string;
  accept: string;
  /** Declining quits the app. */
  quit: string;
  /** Shown instead of the buttons once the player accepted. */
  accepted: string;
  close: string;
}

export const SHARING_STRINGS: Record<GuideLanguage, SharingStrings> = {
  en: {
    title: "Before you start: game sharing",
    lead: "wasfun.lol is free. In return, the app shares your Mayhem games with wasfun.lol, which keeps everyone's grades accurate. You need to accept this to use the app.",
    sentHeading: "What is sent, after each game",
    sent: [
      "A scrambled code per game, so a game counts once",
      "The patch, the game's length and which team won",
      "For all ten players, without names: champion, augments, items, kills, deaths, assists and damage",
      "The augment cards the overlay read on your screen, your rerolls, and the card you took",
      "If you saved a replay of one of your games: each player's healing and shielding on teammates and the damage their augments dealt, read from that replay file",
    ],
    neverHeading: "What is never sent",
    never: [
      "Your name or Riot ID, or anyone else's",
      "Chat, screenshots, or anything outside the game's match history and the replays you saved",
    ],
    how: "After a game ends, the overlay reads your own recent games from the League client; in champion select it also reads your teammates' recent games for their scores. Both are sent in the same anonymous form, without anyone's name, Riot ID or account ID. While the client is idle, it also reads current-patch games of the players in your games and of the players in the games it finds there, and sends them in the same anonymous form. It never reads during a game and sends at most 1000 games a day.",
    required: "Sharing is part of using the app and cannot be turned off. To stop it, uninstall the app. Tray icon › Game sharing… shows this page again.",
    accept: "Accept and continue",
    quit: "Decline and quit",
    accepted: "You accepted. Your Mayhem games are shared after each game. Thank you!",
    close: "Close",
  },
  "zh-TW": {
    title: "開始前：對戰分享",
    lead: "wasfun.lol 免費使用。作為交換，本程式會把你的大混戰對戰分享給 wasfun.lol，讓所有人的評級保持準確。必須同意才能使用本程式。",
    sentHeading: "每場結束後送出的內容",
    sent: [
      "每場對戰一組打亂的代碼，讓同一場只算一次",
      "版本、對戰時間長度、哪一隊獲勝",
      "十位玩家（不含名稱）的英雄、增幅裝置、裝備、擊殺、死亡、助攻與傷害",
      "覆蓋層在你畫面上讀到的增幅裝置卡片、你的重骰，以及你選的那張",
      "你存了錄影檔的自己的對戰：從錄影檔讀出每位玩家對隊友的治療量、護盾量，以及增幅裝置造成的傷害",
    ],
    neverHeading: "絕不送出的內容",
    never: [
      "你或任何人的名稱、Riot ID",
      "聊天、截圖，或對戰紀錄與你存下的錄影檔以外的任何資料",
    ],
    how: "對戰結束後，覆蓋層從英雄聯盟用戶端讀取你自己最近的對戰；選角時也會為了顯示實力分讀取隊友最近的對戰。兩者都以同樣的匿名形式送出，不含任何人的名稱、Riot ID 或帳號 ID。用戶端閒置時，也會讀取與你同場的玩家、以及這些對戰裡其他玩家在目前版本的對戰，並以同樣的匿名形式送出。遊戲中絕不讀取，每天最多送出 1000 場。",
    required: "分享是使用本程式的條件，無法關閉；要停止請解除安裝。系統匣圖示 › Game sharing… 可再次查看本頁。",
    accept: "同意並繼續",
    quit: "不同意並結束",
    accepted: "你已同意。每場大混戰結束後會自動分享，謝謝你！",
    close: "關閉",
  },
  "zh-CN": {
    title: "开始前：对局分享",
    lead: "wasfun.lol 免费使用。作为交换，本程序会把你的大乱斗对局分享给 wasfun.lol，让所有人的评级保持准确。必须同意才能使用本程序。",
    sentHeading: "每局结束后发送的内容",
    sent: [
      "每局一个打乱的代码，让同一局只算一次",
      "版本、对局时长、哪一队获胜",
      "十位玩家（不含名称）的英雄、强化符文、装备、击杀、死亡、助攻与伤害",
      "覆盖层在你屏幕上读到的强化符文卡片、你的重随，以及你选的那张",
      "你保存了回放的自己的对局：从回放文件读出每位玩家对队友的治疗量、护盾量，以及强化符文造成的伤害",
    ],
    neverHeading: "绝不发送的内容",
    never: [
      "你或任何人的名称、Riot ID",
      "聊天、截图，或对局记录与你保存的回放以外的任何数据",
    ],
    how: "对局结束后，覆盖层从英雄联盟客户端读取你自己最近的对局；选人时也会为了显示实力分读取队友最近的对局。两者都以同样的匿名形式发送，不含任何人的名称、Riot ID 或账号 ID。客户端空闲时，也会读取与你同局的玩家、以及这些对局里其他玩家在当前版本的对局，并以同样的匿名形式发送。游戏中绝不读取，每天最多发送 1000 局。",
    required: "分享是使用本程序的条件，无法关闭；要停止请卸载。托盘图标 › Game sharing… 可再次查看本页。",
    accept: "同意并继续",
    quit: "不同意并退出",
    accepted: "你已同意。每局大乱斗结束后会自动分享，谢谢你！",
    close: "关闭",
  },
  ja: {
    title: "始める前に：試合の共有",
    lead: "wasfun.lol は無料です。その代わり、このアプリはあなたの メイヘムの試合を wasfun.lol と共有し、みんなの評価を正確に保ちます。アプリを使うには同意が必要です。",
    sentHeading: "試合後に送信される内容",
    sent: [
      "試合ごとの暗号化されたコード（同じ試合を一度だけ数えるため）",
      "パッチ、試合時間、勝ったチーム",
      "10 人全員の（名前なしの）チャンピオン、オーグメント、アイテム、キル、デス、アシスト、ダメージ",
      "オーバーレイが画面から読み取ったオーグメントのカード、リロール、選んだカード",
      "リプレイを保存した自分の試合：そのリプレイファイルから読み取る、各プレイヤーの味方への回復量とシールド量、オーグメントが与えたダメージ",
    ],
    neverHeading: "送信されない内容",
    never: [
      "あなたや他の人の名前、Riot ID",
      "チャット、スクリーンショット、試合履歴と保存したリプレイ以外のデータ",
    ],
    how: "試合が終わると、オーバーレイは League クライアントからあなた自身の最近の試合を読み取ります。チャンピオン選択ではスコア表示のために味方の最近の試合も読み取ります。どちらも同じ匿名の形で送信し、誰の名前、Riot ID、アカウント ID も含みません。クライアントが待機中のときは、あなたと同じ試合にいたプレイヤーと、その試合で見つかったプレイヤーの現行パッチの試合も読み取り、同じ匿名の形で送信します。試合中は読み取らず、送信は 1 日 1000 試合までです。",
    required: "共有はアプリ利用の条件で、オフにはできません。止めるにはアプリをアンインストールしてください。トレイアイコン › Game sharing… でこのページを再表示できます。",
    accept: "同意して続ける",
    quit: "同意せず終了",
    accepted: "同意しました。メイヘムの試合は毎試合後に共有されます。ありがとうございます！",
    close: "閉じる",
  },
  ko: {
    title: "시작하기 전에: 게임 공유",
    lead: "wasfun.lol은 무료입니다. 대신 이 앱은 아수라장 게임을 wasfun.lol과 공유해 모두의 등급을 정확하게 유지합니다. 앱을 사용하려면 동의해야 합니다.",
    sentHeading: "게임이 끝난 뒤 보내는 내용",
    sent: [
      "게임마다 알아볼 수 없게 바꾼 코드(같은 게임을 한 번만 세기 위해)",
      "패치, 게임 시간, 이긴 팀",
      "10명 모두의(이름 없이) 챔피언, 증강, 아이템, 킬, 데스, 어시스트, 피해량",
      "오버레이가 화면에서 읽은 증강 카드, 새로고침, 고른 카드",
      "리플레이를 저장한 내 게임: 그 리플레이 파일에서 읽은 각 플레이어의 아군 회복량, 아군 보호막량, 증강이 입힌 피해량",
    ],
    neverHeading: "절대 보내지 않는 내용",
    never: [
      "나나 다른 사람의 이름, Riot ID",
      "채팅, 스크린샷, 게임 기록과 저장한 리플레이 밖의 모든 데이터",
    ],
    how: "게임이 끝나면 오버레이가 League 클라이언트에서 내 최근 게임을 읽고, 챔피언 선택 중에는 점수 표시를 위해 팀원의 최근 게임도 읽습니다. 둘 다 같은 익명 형태로 보내며 누구의 이름, Riot ID, 계정 ID도 포함하지 않습니다. 클라이언트가 대기 중일 때는 나와 같은 게임에 있던 플레이어와 그 게임들에 있던 플레이어의 현재 패치 게임도 읽어 같은 익명 형태로 보냅니다. 게임 중에는 읽지 않고 하루 최대 1000게임만 보냅니다.",
    required: "공유는 앱 사용 조건이며 끌 수 없습니다. 멈추려면 앱을 제거하세요. 트레이 아이콘 › Game sharing…에서 이 페이지를 다시 볼 수 있습니다.",
    accept: "동의하고 계속",
    quit: "동의하지 않고 종료",
    accepted: "동의했습니다. 아수라장 게임은 매 게임 후 공유됩니다. 감사합니다!",
    close: "닫기",
  },
  es: {
    title: "Antes de empezar: compartir partidas",
    lead: "wasfun.lol es gratis. A cambio, la aplicación comparte tus partidas de ARAM: Caos con wasfun.lol, lo que mantiene precisas las calificaciones de todos. Debes aceptarlo para usar la aplicación.",
    sentHeading: "Qué se envía después de cada partida",
    sent: [
      "Un código cifrado por partida, para que cada partida cuente una sola vez",
      "El parche, la duración de la partida y qué equipo ganó",
      "De los diez jugadores, sin nombres: campeón, aumentos, objetos, asesinatos, muertes, asistencias y daño",
      "Las cartas de aumento que la superposición leyó en tu pantalla, tus cambios de cartas y la carta que elegiste",
      "Si guardaste la repetición de una de tus partidas: la curación y los escudos de cada jugador sobre sus aliados y el daño que hicieron sus aumentos, leídos de ese archivo",
    ],
    neverHeading: "Qué nunca se envía",
    never: [
      "Tu nombre o Riot ID, ni los de nadie más",
      "El chat, capturas de pantalla o cualquier dato fuera del historial de partidas y de las repeticiones que guardaste",
    ],
    how: "Al terminar una partida, el overlay lee tus propias partidas recientes del cliente de League; en la selección de campeones también lee las partidas recientes de tus compañeros para su puntuación. Ambas se envían de la misma forma anónima, sin el nombre, Riot ID ni ID de cuenta de nadie. Con el cliente inactivo, también lee las partidas del parche actual de los jugadores de tus partidas y de los jugadores de las partidas que encuentra allí, y las envía de la misma forma anónima. Nunca lee durante una partida y envía como máximo 1000 partidas al día.",
    required: "Compartir forma parte del uso de la aplicación y no se puede desactivar. Para dejar de compartir, desinstálala. Icono de la bandeja › Game sharing… vuelve a mostrar esta página.",
    accept: "Aceptar y continuar",
    quit: "Rechazar y salir",
    accepted: "Has aceptado. Tus partidas de ARAM: Caos se comparten después de cada partida. ¡Gracias!",
    close: "Cerrar",
  },
  "pt-BR": {
    title: "Antes de começar: compartilhamento de partidas",
    lead: "O wasfun.lol é gratuito. Em troca, o app compartilha suas partidas de ARAM: Desordem com o wasfun.lol, o que mantém as notas de todos precisas. Você precisa aceitar para usar o app.",
    sentHeading: "O que é enviado depois de cada partida",
    sent: [
      "Um código embaralhado por partida, para que cada partida conte uma vez só",
      "O patch, a duração da partida e qual time venceu",
      "Dos dez jogadores, sem nomes: campeão, aprimoramentos, itens, abates, mortes, assistências e dano",
      "As cartas de aprimoramento que a sobreposição leu na sua tela, suas trocas de cartas e a carta que você escolheu",
      "Se você salvou o replay de uma das suas partidas: a cura e os escudos de cada jogador nos aliados e o dano causado pelos aprimoramentos, lidos desse arquivo",
    ],
    neverHeading: "O que nunca é enviado",
    never: [
      "Seu nome ou Riot ID, nem os de ninguém",
      "Chat, capturas de tela ou qualquer dado fora do histórico de partidas e dos replays que você salvou",
    ],
    how: "Quando uma partida termina, o overlay lê suas próprias partidas recentes no cliente do League; na seleção de campeões também lê as partidas recentes dos seus colegas para a pontuação. Ambas são enviadas da mesma forma anônima, sem nome, Riot ID ou ID de conta de ninguém. Com o cliente ocioso, ele também lê as partidas do patch atual dos jogadores das suas partidas e dos jogadores das partidas que encontra ali, e as envia da mesma forma anônima. Nunca lê durante a partida e envia no máximo 1000 partidas por dia.",
    required: "O compartilhamento faz parte do uso do app e não pode ser desligado. Para parar, desinstale o app. Ícone da bandeja › Game sharing… mostra esta página de novo.",
    accept: "Aceitar e continuar",
    quit: "Recusar e sair",
    accepted: "Você aceitou. Suas partidas de ARAM: Desordem são compartilhadas após cada partida. Obrigado!",
    close: "Fechar",
  },
  de: {
    title: "Bevor es losgeht: Spiele teilen",
    lead: "wasfun.lol ist kostenlos. Im Gegenzug teilt die App deine ARAM: Chaos-Spiele mit wasfun.lol, damit die Bewertungen für alle genau bleiben. Du musst zustimmen, um die App zu nutzen.",
    sentHeading: "Was nach jedem Spiel gesendet wird",
    sent: [
      "Ein verschlüsselter Code pro Spiel, damit jedes Spiel nur einmal zählt",
      "Der Patch, die Spieldauer und welches Team gewonnen hat",
      "Für alle zehn Spieler, ohne Namen: Champion, Augmentierungen, Gegenstände, Kills, Tode, Assists und Schaden",
      "Die Augment-Karten, die das Overlay auf deinem Bildschirm gelesen hat, deine Neuwürfe und die Karte, die du genommen hast",
      "Wenn du ein Replay eines deiner Spiele gespeichert hast: die Heilung und Schilde jedes Spielers auf Verbündete und den Schaden seiner Augments, aus dieser Replay-Datei gelesen",
    ],
    neverHeading: "Was nie gesendet wird",
    never: [
      "Dein Name oder deine Riot ID, oder die von anderen",
      "Chat, Screenshots oder alles außerhalb des Spielverlaufs und deiner gespeicherten Replays",
    ],
    how: "Nach einem Spiel liest das Overlay deine eigenen letzten Spiele aus dem League-Client; in der Championauswahl liest es für die Wertung auch die letzten Spiele deiner Mitspieler. Beides wird in derselben anonymen Form gesendet, ohne Namen, Riot ID oder Konto-ID von irgendwem. Ist der Client im Leerlauf, liest es außerdem die Spiele des aktuellen Patches von Spielern aus deinen Spielen und von Spielern aus den dort gefundenen Spielen und sendet sie in derselben anonymen Form. Es liest nie während eines Spiels und sendet höchstens 1000 Spiele pro Tag.",
    required: "Das Teilen gehört zur Nutzung der App und lässt sich nicht abschalten. Um es zu beenden, deinstalliere die App. Tray-Symbol › Game sharing… zeigt diese Seite wieder.",
    accept: "Zustimmen und weiter",
    quit: "Ablehnen und beenden",
    accepted: "Du hast zugestimmt. Deine ARAM: Chaos-Spiele werden nach jedem Spiel geteilt. Danke!",
    close: "Schließen",
  },
  fr: {
    title: "Avant de commencer : partage des parties",
    lead: "wasfun.lol est gratuit. En échange, l'application partage tes parties Mayhem avec wasfun.lol, ce qui garde les notes de tous précises. Tu dois accepter pour utiliser l'application.",
    sentHeading: "Ce qui est envoyé après chaque partie",
    sent: [
      "Un code brouillé par partie, pour qu'une partie ne compte qu'une fois",
      "Le patch, la durée de la partie et l'équipe gagnante",
      "Pour les dix joueurs, sans noms : champion, augments, objets, éliminations, morts, assistances et dégâts",
      "Les cartes d'augment que l'overlay a lues sur ton écran, tes relances et la carte que tu as prise",
      "Si tu as enregistré le replay d'une de tes parties : les soins et boucliers de chaque joueur sur ses alliés et les dégâts de ses augments, lus dans ce fichier",
    ],
    neverHeading: "Ce qui n'est jamais envoyé",
    never: [
      "Ton nom ou ton Riot ID, ni ceux des autres",
      "Le chat, les captures d'écran ou tout ce qui sort de l'historique des parties et des replays que tu as enregistrés",
    ],
    how: "À la fin d’une partie, l’overlay lit vos propres parties récentes dans le client League ; pendant la sélection des champions, il lit aussi les parties récentes de vos coéquipiers pour leur score. Les deux sont envoyées sous la même forme anonyme, sans le nom, le Riot ID ni l’ID de compte de personne. Quand le client est inactif, il lit aussi les parties du patch actuel des joueurs de vos parties et des joueurs des parties qu’il y trouve, et les envoie sous la même forme anonyme. Il ne lit jamais pendant une partie et envoie au plus 1000 parties par jour.",
    required: "Le partage fait partie de l'utilisation de l'application et ne peut pas être désactivé. Pour l'arrêter, désinstalle l'application. Icône de la barre des tâches › Game sharing… réaffiche cette page.",
    accept: "Accepter et continuer",
    quit: "Refuser et quitter",
    accepted: "Tu as accepté. Tes parties Mayhem sont partagées après chaque partie. Merci !",
    close: "Fermer",
  },
  ru: {
    title: "Перед началом: передача игр",
    lead: "wasfun.lol бесплатен. Взамен приложение передаёт ваши игры ARAM: Хаос на wasfun.lol, чтобы оценки оставались точными для всех. Чтобы пользоваться приложением, нужно согласиться.",
    sentHeading: "Что отправляется после каждой игры",
    sent: [
      "Зашифрованный код игры, чтобы каждая игра учитывалась один раз",
      "Патч, длительность игры и победившая команда",
      "Для всех десяти игроков, без имён: чемпион, усиления, предметы, убийства, смерти, помощь и урон",
      "Карточки усилений, которые оверлей считал с вашего экрана, ваши перебросы и выбранная карточка",
      "Если вы сохранили запись своей игры: лечение и щиты каждого игрока на союзниках и урон от его усилений, считанные из этого файла записи",
    ],
    neverHeading: "Что никогда не отправляется",
    never: [
      "Ваше имя или Riot ID, а также чужие",
      "Чат, снимки экрана и всё, что не входит в историю матчей и сохранённые вами записи",
    ],
    how: "После матча оверлей читает ваши последние матчи из клиента League, а в выборе чемпионов — ещё и последние матчи союзников для их оценки. И те и другие отправляются в одном анонимном виде, без чьих-либо имён, Riot ID и ID аккаунтов. Когда клиент простаивает, он также читает матчи текущего патча игроков из ваших матчей и игроков из найденных там матчей и отправляет их в том же анонимном виде. Во время матча он ничего не читает и отправляет не больше 1000 матчей в день.",
    required: "Передача игр — условие использования приложения, её нельзя отключить. Чтобы прекратить, удалите приложение. Значок в трее › Game sharing… снова откроет эту страницу.",
    accept: "Принять и продолжить",
    quit: "Отказаться и выйти",
    accepted: "Вы согласились. Ваши игры ARAM: Хаос передаются после каждой игры. Спасибо!",
    close: "Закрыть",
  },
  vi: {
    title: "Trước khi bắt đầu: chia sẻ trận đấu",
    lead: "wasfun.lol miễn phí. Đổi lại, ứng dụng chia sẻ các trận Mayhem của bạn với wasfun.lol để điểm đánh giá luôn chính xác cho mọi người. Bạn cần đồng ý để dùng ứng dụng.",
    sentHeading: "Những gì được gửi sau mỗi trận",
    sent: [
      "Một mã đã xáo trộn cho mỗi trận, để mỗi trận chỉ được tính một lần",
      "Phiên bản, thời lượng trận và đội thắng",
      "Của cả mười người chơi, không kèm tên: tướng, augment, trang bị, hạ gục, chết, hỗ trợ và sát thương",
      "Các thẻ augment mà lớp phủ đọc được trên màn hình của bạn, các lần đổi thẻ và thẻ bạn đã chọn",
      "Nếu bạn đã lưu bản ghi lại một trận của mình: lượng hồi máu và lá chắn mỗi người chơi tạo cho đồng đội và sát thương augment của họ, đọc từ tệp đó",
    ],
    neverHeading: "Những gì không bao giờ được gửi",
    never: [
      "Tên hoặc Riot ID của bạn hay của bất kỳ ai",
      "Trò chuyện, ảnh chụp màn hình hoặc bất cứ thứ gì ngoài lịch sử đấu và các bản ghi lại bạn đã lưu",
    ],
    how: "Khi trận kết thúc, lớp phủ đọc các trận gần đây của chính bạn từ client League; khi chọn tướng, nó cũng đọc các trận gần đây của đồng đội để tính điểm. Cả hai được gửi theo cùng dạng ẩn danh, không có tên, Riot ID hay ID tài khoản của bất kỳ ai. Khi client rảnh, nó cũng đọc các trận ở bản cập nhật hiện tại của những người chơi trong trận của bạn và của những người chơi trong các trận tìm thấy ở đó, rồi gửi theo cùng dạng ẩn danh. Nó không bao giờ đọc trong trận và gửi tối đa 1000 trận mỗi ngày.",
    required: "Chia sẻ là điều kiện để dùng ứng dụng và không thể tắt. Muốn dừng, hãy gỡ cài đặt ứng dụng. Biểu tượng khay hệ thống › Game sharing… sẽ mở lại trang này.",
    accept: "Đồng ý và tiếp tục",
    quit: "Từ chối và thoát",
    accepted: "Bạn đã đồng ý. Các trận Mayhem được chia sẻ sau mỗi trận. Cảm ơn bạn!",
    close: "Đóng",
  },
  tr: {
    title: "Başlamadan önce: oyun paylaşımı",
    lead: "wasfun.lol ücretsizdir. Karşılığında uygulama ARAM: Şamata oyunlarını wasfun.lol ile paylaşır; bu, herkesin notlarını doğru tutar. Uygulamayı kullanmak için kabul etmen gerekir.",
    sentHeading: "Her oyundan sonra gönderilenler",
    sent: [
      "Her oyun için karıştırılmış bir kod, böylece bir oyun yalnızca bir kez sayılır",
      "Yama, oyunun süresi ve hangi takımın kazandığı",
      "On oyuncunun hepsi için, isimler olmadan: şampiyon, güçlendirmeler, eşyalar, öldürmeler, ölümler, asistler ve hasar",
      "Katmanın ekranında okuduğu güçlendirme kartları, kart yenilemelerin ve aldığın kart",
      "Bir maçının tekrarını kaydettiysen: o tekrar dosyasından okunan, her oyuncunun takım arkadaşlarına yaptığı iyileştirme ve kalkan ile güçlendirmelerinin verdiği hasar",
    ],
    neverHeading: "Asla gönderilmeyenler",
    never: [
      "Senin ya da başkasının adı veya Riot ID'si",
      "Sohbet, ekran görüntüleri ya da maç geçmişi ve kaydettiğin tekrarlar dışındaki her şey",
    ],
    how: "Maç bittiğinde katman League istemcisinden kendi son maçlarınızı okur; şampiyon seçiminde puanları için takım arkadaşlarınızın son maçlarını da okur. İkisi de aynı anonim biçimde, kimsenin adı, Riot ID'si veya hesap kimliği olmadan gönderilir. İstemci boştayken, maçlarınızdaki oyuncuların ve orada bulduğu maçlardaki oyuncuların güncel yamadaki maçlarını da okur ve aynı anonim biçimde gönderir. Maç sırasında asla okumaz ve günde en fazla 1000 maç gönderir.",
    required: "Paylaşım uygulamayı kullanmanın bir parçasıdır ve kapatılamaz. Durdurmak için uygulamayı kaldır. Sistem tepsisi simgesi › Game sharing… bu sayfayı yeniden gösterir.",
    accept: "Kabul et ve devam et",
    quit: "Reddet ve çık",
    accepted: "Kabul ettin. ARAM: Şamata oyunların her oyundan sonra paylaşılır. Teşekkürler!",
    close: "Kapat",
  },
  pl: {
    title: "Zanim zaczniesz: udostępnianie gier",
    lead: "wasfun.lol jest darmowy. W zamian aplikacja udostępnia twoje gry ARAM: Chaos serwisowi wasfun.lol, dzięki czemu oceny są dokładne dla wszystkich. Aby korzystać z aplikacji, musisz to zaakceptować.",
    sentHeading: "Co jest wysyłane po każdej grze",
    sent: [
      "Zaszyfrowany kod gry, żeby każda gra liczyła się raz",
      "Patch, czas trwania gry i zwycięska drużyna",
      "Dla wszystkich dziesięciu graczy, bez nazw: bohater, wzmocnienia, przedmioty, zabójstwa, zgony, asysty i obrażenia",
      "Karty wzmocnień, które nakładka odczytała z twojego ekranu, twoje przelosowania i wybrana karta",
      "Jeśli zapisałeś powtórkę swojej gry: leczenie i tarcze każdego gracza na sojusznikach oraz obrażenia jego wzmocnień, odczytane z tego pliku",
    ],
    neverHeading: "Co nigdy nie jest wysyłane",
    never: [
      "Twoja nazwa ani Riot ID, ani nikogo innego",
      "Czat, zrzuty ekranu ani nic spoza historii gier i zapisanych powtórek",
    ],
    how: "Po zakończeniu gry nakładka odczytuje z klienta League twoje ostatnie gry; w wyborze bohaterów odczytuje też ostatnie gry sojuszników, by pokazać ich wynik. Jedne i drugie są wysyłane w tej samej anonimowej formie, bez niczyjej nazwy, Riot ID ani ID konta. Gdy klient jest bezczynny, odczytuje też gry z bieżącego patcha graczy z twoich gier oraz graczy z gier tam znalezionych i wysyła je w tej samej anonimowej formie. Nigdy nie odczytuje w trakcie gry i wysyła najwyżej 1000 gier dziennie.",
    required: "Udostępnianie jest warunkiem korzystania z aplikacji i nie można go wyłączyć. Aby je zatrzymać, odinstaluj aplikację. Ikona w zasobniku › Game sharing… ponownie pokaże tę stronę.",
    accept: "Akceptuję i kontynuuję",
    quit: "Odrzucam i wychodzę",
    accepted: "Zaakceptowano. Twoje gry ARAM: Chaos są udostępniane po każdej grze. Dziękujemy!",
    close: "Zamknij",
  },
};
