# wasfun.lol 搬到 Oracle Cloud：Jason 的逐步指南

> Status: **DRAFT / FUTURE PLAN**（2026-11-02；僅作備案，Oracle 主機從未建立，現在跑在 Mac mini，見 `docs/operations/mac-mini-hosting.md`）。技術細節與原因見
> `docs/operations/oracle-cloud.md`；腳本在 `deploy/oracle/`。

整體目標：每月 $0。Oracle 免費 ARM 主機跑網站，Cloudflare 免費方案當 CDN 和 HTTPS。
切換前 Vercel 一直照常上線；切換後出問題，一分鐘內可以切回 Vercel。

按鈕名稱寫成「中文介面（英文介面）」，介面語言不同時照括號裡的找。
所有密碼、金鑰、Token 只貼在網頁或主機的終端機裡，**不要貼到聊天**。

需要你親手做的事，大約 1.5 到 2 小時，可以分幾天做：

| 步驟 | 在哪裡 | 時間 |
| --- | --- | --- |
| 1. 註冊 Oracle 帳號 | 瀏覽器 | 15 分鐘 |
| 2. 開 ARM 主機 | Oracle 主控台 | 10 分鐘（搶不到名額時要重試） |
| 3. 合併 PR、在主機跑安裝腳本 | GitHub + Mac mini 終端機 | 15 分鐘 |
| 4. 把 Vercel 的環境變數搬過去 | Mac mini 終端機 | 10 分鐘 |
| 5. 網域搬到 Cloudflare（訪客看不出差別） | Cloudflare + Porkbun | 20 分鐘 + 等生效 |
| 6. 接上 Cloudflare Tunnel、測試網址 | Cloudflare + 主機 | 15 分鐘 |
| 7. 正式切換 | Cloudflare | 5 分鐘 |

---

## 1. 註冊 Oracle Cloud 帳號

1. 打開 <https://signup.cloud.oracle.com>。
2. 國家選 **台灣**，填 email，驗證信箱。
3. 帳戶類型（Account type）選 **個人（Individual）**。
4. 雲端帳戶名稱（Cloud Account Name）：例如 `wasfun`，之後登入要用，記下來。
5. **主區域（Home Region）**：選 **Japan Central (Osaka)**（日本大阪）。
   - ⚠️ 主區域**註冊後永遠不能改**，免費主機只能開在主區域。
   - 選大阪的原因：資料庫 Supabase 在東京，大阪到東京約 10 ms；東京的免費 ARM 名額最難搶。
   - 想改選東京也可以，但「容量不足」的機率較高。
6. 地址、電話：照實填（要和信用卡帳單地址一致）。
7. 信用卡驗證：用**實體信用卡**（金融卡、預付卡、虛擬卡常被拒）。Oracle 會做一筆小額暫時授權，之後退回。
   **只要不升級、不開付費資源，不會扣款。**
8. 勾同意條款 → 開始免費試用（Start my free trial）。開通通常幾分鐘，有時要到隔天，會收到 email。

帳號會先有 30 天 US$300 試用額度，之後自動變成「永久免費（Always Free）」。
試用期間也請只開標有「永久免費資格（Always Free-eligible）」的資源。

### 要不要升級「隨用隨付（Pay As You Go）」？

- 升級後**只要只用免費資源，仍是 $0**，但開錯規格會真的扣錢。
- 好處：開 ARM 主機比較少遇到「容量不足」；據多方回報也比較不會被當成閒置主機回收。
- 建議：**先不要升級**。第 2 步連續幾天都搶不到名額，再升級並設預算警示：
  主控台 → 帳單與成本管理（Billing & Cost Management）→ 預算（Budgets）→ 建立預算（Create Budget），金額 US$1，寄信到你的 email。

---

## 2. 建立 ARM 主機（VM）

### 2a. 先準備 SSH 金鑰（Mac mini 終端機，貼一次）

```bash
ls ~/.ssh/id_ed25519.pub >/dev/null 2>&1 || ssh-keygen -t ed25519 -N "" -f ~/.ssh/id_ed25519; pbcopy < ~/.ssh/id_ed25519.pub; echo "公鑰已複製"
```

### 2b. 建立執行處理

1. 登入 <https://cloud.oracle.com>，右上角確認區域是 **Japan Central (Osaka)**。
2. 左上選單 ☰ → 運算（Compute）→ 執行處理（Instances）→ **建立執行處理（Create instance）**。
3. 名稱：`wasfun-web`。
4. 映像檔與資源配置（Image and shape）：
   - 映像檔（Image）→ 變更映像檔（Change image）→ **Canonical Ubuntu** → **24.04**（不要選 Minimal）。
   - 資源配置（Shape）→ 變更資源配置（Change shape）→ **Ampere** → **VM.Standard.A1.Flex**。
   - OCPU 與記憶體：選頁面上標示「永久免費資格（Always Free-eligible）」的上限。
     2026 年 6 月起多方回報上限是 **2 OCPU / 12 GB**（之前是 4 / 24）。頁面寫多少就用多少，不要超過。
5. 網路（Networking）：建立新的虛擬雲端網路（Create new virtual cloud network）＋公用子網路（public subnet），
   **指定公用 IPv4 位址（Assign a public IPv4 address）打勾**。
6. 新增 SSH 金鑰（Add SSH keys）→ **貼上公開金鑰（Paste public keys）** → 按 ⌘V 貼上 2a 複製的內容。
7. 開機磁碟區（Boot volume）→ 勾「指定自訂開機磁碟區大小」→ **100 GB**（免費總額 200 GB）。
8. 建立（Create）。狀態變成「執行中（Running）」後，記下**公用 IP 位址（Public IP address）**，下面寫成 `<IP>`。

### 2c. 遇到「容量不足（Out of capacity / Out of host capacity）」

這是 Oracle 免費 ARM 最常見的問題，不是你做錯。依序試：

1. 換個時間再按建立。日本清晨（台北時間 05:00–08:00，UTC 21:00–00:00）比較容易成功。
2. 先開小一點：**1 OCPU / 6 GB**。開成功後可以到 執行處理 → 編輯（Edit）→ 編輯資源配置（Edit shape）加到上限。
3. 連續兩三天都失敗：升級隨用隨付（見上方），通常馬上就能開。
4. 還是不行就跟我說，我寫一個在 Oracle Cloud Shell 自動重試的指令給你。

---

## 3. 合併 PR、在主機上跑安裝腳本

1. 先把這個 PR（Oracle 搬家的 draft PR）按 **Ready for review** 再合併。
   主機只會部署 `main`，PR 沒合併前主機上的部署會失敗。
   合併會照常觸發一次 Vercel 部署，Vercel 上的行為不變。
2. Mac mini 終端機貼一次（把 `<IP>` 換成主機 IP；第一次連線問 yes/no 時輸入 `yes`）：

```bash
cd ~/Desktop/wasfun.lol && git fetch origin main && git archive origin/main deploy/oracle | ssh ubuntu@<IP> 'rm -rf ~/wasfun-setup && mkdir -p ~/wasfun-setup && tar -x -C ~/wasfun-setup && sudo bash ~/wasfun-setup/deploy/oracle/setup-vm.sh'
```

3. 腳本最後會印出一段 `ssh-ed25519 AAAA... wasfun-oracle-deploy`，這是主機讀取 GitHub 用的**唯讀**鑰匙：
   - GitHub → `jasonzoidclawd-rgb/wasfun.lol` → 設定（Settings）→ **Deploy keys** → **Add deploy key**
   - Title：`oracle-vm`；Key：貼上那一行；**不要**勾 Allow write access → Add key。
4. 再跑一次安裝腳本：

```bash
ssh ubuntu@<IP> 'sudo bash ~/wasfun-setup/deploy/oracle/setup-vm.sh'
```

這次會看到 `Done. Status:`，下面列出還沒做的步驟。

---

## 4. 把 Vercel 的環境變數搬到主機

Mac mini 終端機貼一次。第一次會開瀏覽器要你登入 Vercel，用平常的帳號登入即可：

```bash
cd ~/Desktop/wasfun.lol && npx --yes vercel@latest link --yes --project mayhem-oracle && npx --yes vercel@latest env pull --yes --environment=production /tmp/wasfun.env && scp /tmp/wasfun.env ubuntu@<IP>:/tmp/wasfun.env && rm /tmp/wasfun.env && ssh ubuntu@<IP> 'sudo bash ~/wasfun-setup/deploy/oracle/setup-vm.sh --import-env /tmp/wasfun.env'
```

- 會列出搬過去的**變數名稱**（不顯示值）。把那段輸出貼給我核對。
- 若出現「These came back EMPTY」：那些是 Vercel 標成「敏感（Sensitive）」的變數，Vercel 不給下載。
  到 Vercel → mayhem-oracle → Settings → Environment Variables 一個個複製值，然後在主機上：
  `ssh ubuntu@<IP>` → `sudo nano /etc/wasfun/web.env` → 填在 `=` 後面 → Ctrl+O 存檔、Ctrl+X 離開。
- 開始第一次建置（2 OCPU 預計 30–60 分鐘，第一次會量出實際時間）：

```bash
ssh ubuntu@<IP> 'sudo systemctl start --no-block wasfun-deploy.service; sleep 5; sudo journalctl -u wasfun-deploy -n 5 --no-pager'
```

做完跟我說，我會告訴你怎麼看建置結果（`/srv/wasfun/state/last-result`）。

---

## 5. 網域搬到 Cloudflare（這一步訪客看不出任何差別）

1. 到 <https://dash.cloudflare.com/sign-up> 註冊（免費），右上角頭像 → 語言可以切成繁體中文。
2. **新增網域（Add a domain）** → 輸入 `wasfun.lol` → 選 **Free（免費）** 方案。
3. Cloudflare 會自動掃描現有 DNS 紀錄。**逐筆核對**，要和 Porkbun 的完全一樣：
   - `wasfun.lol` 和 `www` 指向 Vercel 的紀錄（通常是 `A 76.76.21.21`、`CNAME cname.vercel-dns.com`）：
     **Proxy 狀態（Proxy status）點成灰色雲「僅 DNS（DNS only）」**。這樣流量仍直接到 Vercel。
   - Google Search Console、Bing 的 `TXT` 驗證紀錄、AdSense 或 email 相關（`MX`、`TXT`）全部要在。
   - Porkbun 的「URL 轉址」或 `ALIAS` 不會被掃到，有的話截圖給我。
4. 先到 **Porkbun** → Domain Management → wasfun.lol → **DNSSEC**：如果有開，先**關掉**（不關會整站斷線）。
5. Porkbun → wasfun.lol → **Authoritative Nameservers** → 改成 Cloudflare 給你的兩個（例如 `xxx.ns.cloudflare.com`）→ 存檔。
6. 等 Cloudflare 寄「網域已啟用（active）」的信，通常 1 小時內，最多 24 小時。
7. Cloudflare → wasfun.lol → **SSL/TLS** → 概觀（Overview）→ 設定（Configure）→ **完整（嚴格）Full (strict)**。

---

## 6. 接上 Cloudflare Tunnel，用測試網址檢查

Tunnel 讓主機主動連到 Cloudflare，主機不用開放任何網站連接埠，也不用管 HTTPS 憑證。

1. Cloudflare 左側選單 → **Zero Trust**（或 網路（Networking）→ **通道（Tunnels）**）。
   第一次進 Zero Trust 要取團隊名稱並選 **Free** 方案。
2. 網路（Networks）→ 通道（Tunnels）→ **建立通道（Create a tunnel）** → 選 **Cloudflared** → 名稱 `wasfun-oracle`。
3. 環境選 **Debian**、架構選 **arm64**。頁面會給一行 `sudo cloudflared service install eyJ...`。
   **只複製這一行**（安裝腳本已經裝好 cloudflared），在 Mac mini 終端機：
   `ssh ubuntu@<IP>`，貼上那一行執行，然後 `exit`。
   Cloudflare 頁面下方的 Connectors 會變成「已連線（Connected）」。
4. 下一步：公用主機名稱（Public hostname / Published application）：
   - 子網域（Subdomain）`oci`，網域 `wasfun.lol`
   - 服務（Service）類型 **HTTP**，URL `localhost:3000`
   - 儲存。
5. 等第 4 步的第一次建置完成後，打開 <https://oci.wasfun.lol/zh-TW>，應該看到網站。
   <https://oci.wasfun.lol/.well-known/wasfun-release.txt> 會顯示目前部署的 commit。
6. **快取規則**：wasfun.lol → 快取（Caching）→ **快取規則（Cache Rules）** → 建立規則（Create rule）：
   - 規則名稱：`wasfun pages`
   - 點「編輯運算式（Edit expression）」，貼上：

     ```
     (http.request.method eq "GET" and not http.request.uri.query contains "_rsc" and not any(http.request.headers["rsc"][*] eq "1") and not any(http.request.headers["next-router-prefetch"][*] eq "1") and (http.request.uri.path in {"/zh-TW" "/zh-CN" "/ja" "/ko" "/es" "/pt-BR" "/de" "/fr" "/ru" "/vi" "/tr" "/pl"} or starts_with(http.request.uri.path, "/zh-TW/") or starts_with(http.request.uri.path, "/zh-CN/") or starts_with(http.request.uri.path, "/ja/") or starts_with(http.request.uri.path, "/ko/") or starts_with(http.request.uri.path, "/es/") or starts_with(http.request.uri.path, "/pt-BR/") or starts_with(http.request.uri.path, "/de/") or starts_with(http.request.uri.path, "/fr/") or starts_with(http.request.uri.path, "/ru/") or starts_with(http.request.uri.path, "/vi/") or starts_with(http.request.uri.path, "/tr/") or starts_with(http.request.uri.path, "/pl/")))
     ```

   - 快取資格（Cache eligibility）：**符合快取資格（Eligible for cache）**
   - Edge TTL：**使用快取控制標頭（若有），沒有則略過快取（Use cache-control header if present, bypass cache if not）**
   - 瀏覽器 TTL（Browser TTL）：**遵循來源（Respect origin）**
   - 部署（Deploy）。
   - 運算式後面兩段（`rsc`、`next-router-prefetch` 標頭）一定要有。2026-11-11 少了這兩段，首頁 `/` 被存成網頁背後的資料，所有訪客都看到一串亂碼。
     只快取帶語言前綴的網址（`/zh-TW/...` 等）。沒有前綴的英文網址要回 Mac mini，因為中文瀏覽器打開它們會被轉到 `/zh-TW/...`，被快取就不會轉了。
     設好後檢查：`curl -s -o /dev/null -w '%{content_type}\n' https://wasfun.lol/` 要顯示 `text/html`。
7. **部署後清快取用的 Token**：右上頭像 → 我的設定檔（My Profile）→ API 權杖（API Tokens）→ 建立權杖（Create Token）→
   自訂權杖（Custom token）：
   - 權限（Permissions）：區域（Zone）／ 快取清除（Cache Purge）／ 清除（Purge）
   - 區域資源（Zone Resources）：包含（Include）／ 特定區域（Specific zone）／ wasfun.lol
   - 建立後**複製 Token**（只會顯示一次）。區域 ID（Zone ID）在 wasfun.lol 概觀（Overview）頁右下角。
   - 在主機上：`ssh ubuntu@<IP>` → `sudo nano /etc/wasfun/deploy.env` → 填 `CF_ZONE_ID=` 和 `CF_API_TOKEN=` → 存檔離開。
8. **安全性**：wasfun.lol → 安全性（Security）→ 機器人（Bots）→ **機器人對抗模式（Bot Fight Mode）保持關閉**。
   免費方案無法讓 `/api/` 例外，打開會擋到 overlay。AI 爬蟲的開關照你之前的決定（目前未定）。

測完跟我說，我會從雲端再檢查一次 `oci.wasfun.lol`。

---

## 7. 正式切換（建議避開 26.22 改版日）

**不要在 台北時間 11/4 08:00 到 11/6 08:00（UTC 11/4 00:00 到 11/6 00:00）之間切換**，那兩天是 26.22 改版和資料更新的關鍵期。

1. Cloudflare → wasfun.lol → **DNS** → 記錄（Records）：刪掉 `wasfun.lol` 和 `www` 指向 Vercel 的兩筆（先截圖留底）。
2. 回到 Zero Trust → 通道（Tunnels）→ `wasfun-oracle` → 公用主機名稱 → 新增兩筆：
   - 子網域留空、網域 `wasfun.lol` → HTTP `localhost:3000`
   - 子網域 `www`、網域 `wasfun.lol` → HTTP `localhost:3000`
3. 一兩分鐘後檢查：
   - <https://wasfun.lol/.well-known/wasfun-release.txt> 顯示 commit（Vercel 會是 404）。
   - 用 Google 登入一次、打開 /account。
   - overlay 登入與上傳一場對戰。
4. 跟我說「切好了」，我會檢查快取命中與 API，並更新專案記憶。

### 出問題時切回 Vercel（一分鐘）

Cloudflare → 通道 → 刪掉 `wasfun.lol`、`www` 兩筆公用主機名稱 → DNS → 新增：
- `A`、名稱 `@`、內容 `76.76.21.21`、**僅 DNS（灰色雲）**
- `CNAME`、名稱 `www`、內容 `cname.vercel-dns.com`、**僅 DNS（灰色雲）**

前提是 Vercel 還沒被暫停。所以切換後一週內**不要**斷開 Vercel 的 Git 連線；穩定一週後，我會請你到
Vercel → mayhem-oracle → Settings → Git → Disconnect，讓 Vercel 不再建置。

### 只退回上一版網站（主機上）

```bash
ssh ubuntu@<IP> 'sudo -u wasfun bash /srv/wasfun/current/deploy/oracle/rollback.sh'
```

退回後自動部署會暫停，等修好後再強制部署：
`ssh ubuntu@<IP> 'sudo touch /srv/wasfun/state/force && sudo systemctl start --no-block wasfun-deploy.service'`
