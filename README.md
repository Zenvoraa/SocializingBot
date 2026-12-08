<div dir="rtl">

# دیتینگ‌بات | DatingBot

پلتفرم دوستیابی و ارتباط اجتماعی مبتنی بر تلگرام، همراه با پنل مدیریت وب فارسی و انگلیسی.

[راهنمای نصب فارسی](INSTALL_FA.md) · [امنیت](SECURITY.md) · [راهنمای انتشار در GitHub](GITHUB_RELEASE.md)

## معرفی پروژه

**DatingBot** یک سامانه کامل دوستیابی و ارتباط اجتماعی است که از ربات تلگرام، API بک‌اند، پایگاه داده MongoDB، Redis و پنل مدیریتی Next.js استفاده می‌کند.
کاربران می‌توانند ثبت‌نام کنند، پروفایل بسازند، افراد را کشف کنند، با هم تطابق پیدا کنند، گفتگوی خصوصی داشته باشند و از امکانات کیف پول و اشتراک استفاده کنند.

## قابلیت‌های پیاده‌شده

### ربات تلگرام

- انتخاب زبان فارسی یا انگلیسی هنگام اولین استفاده و امکان تغییر زبان بعداً
- راهنمای گام‌به‌گام ثبت‌نام، تأیید سن و پذیرش شرایط
- ساخت و ویرایش پروفایل، شهر، سن، جنسیت، بیوگرافی، علایق و ترجیحات تطابق
- ثبت‌نام و مدیریت پروفایل بدون امکان آپلود یا نمایش عکس پروفایل
- کشف افراد سازگار و پاسخ لایک، رد، بلاک و گزارش
- تشکیل تطابق دوطرفه و ارسال درخواست معرفی ویژه
- گفتگوی تصادفی ناشناس و مدیریت نشست‌های گفتگو
- پیام‌رسانی خصوصی و ارسال متن، عکس، ویس و سند
- کیف پول، خرید سکه، شارژ دستی بانکی، اشتراک VIP و هدیه‌های مجازی
- دعوت دوستان، پاداش روزانه و پاداش تکمیل پروفایل
- اعلان‌های تطابق، پیام، هدیه، پرداخت و پاداش

### پنل مدیریت وب

- داشبورد، آمار کاربران، تطابق‌ها، گفتگوها و درآمد
- مدیریت کاربران، وضعیت حساب و تأیید سن
- مدیریت پروفایل‌ها، گزارش‌ها، مسدودیت‌ها و لاگ‌های نظارتی
- مدیریت پرداخت‌ها، تایید یا رد واریزهای بانکی
- مدیریت کیف پول و تراکنش‌ها
- مدیریت بسته‌های سکه، تعرفه امکانات و اشتراک‌های VIP
- مدیریت هدیه‌ها و دعوت‌های دوستان
- تنظیمات پلتفرم، اعلان‌ها و احراز هویت دومرحله‌ای
- مدیریت ادمین‌ها توسط مالک اصلی فقط
- رابط کاملاً فارسی و انگلیسی با چیدمان RTL/LTR

### مالک اصلی و ادمین‌ها

- مالک اصلی دائمی با شناسه عددی تلگرام از طریق `MAIN_OWNER_TELEGRAM_ID`
- افزودن ادمین دیگر فقط با شناسه عددی تلگرام
- دسترسی کامل ادمین‌های جدید به امکانات مدیریتی عادی
- عدم دسترسی ادمین معمولی به بخش مدیریت ادمین‌ها
- حذف ادمین و لغو فوری دسترسی وب و ربات
- حفظ حساب کاربری و پروفایل ادمین حذف‌شده

## ساختار پروژه

```text
backend/                 Backend Node.js، ربات تلگرام، API و Workerها
admin/                   پنل مدیریتی Next.js
docs/                    مستندات معماری، امنیت، دیتابیس و استقرار
nginx/                   تنظیمات Reverse Proxy و HTTPS
scripts/                 نصب، به‌روزرسانی، پشتیبان، بازیابی و حذف نصب
docker-compose.yml       اجرای توسعه
docker-compose.prod.yml  اجرای Production
uploads/                 فایل‌های آپلودی و تصاویر هدیه
```

## معماری فنی

- **Backend:** Node.js، Express و Telegraf
- **پایگاه داده:** MongoDB با Mongoose
- **کش و صف‌های موقت:** Redis و ioredis
- **گفتگوی زنده:** Socket.IO
- **پنل وب:** Next.js 15 و React
- **احراز هویت ادمین:** JWT، bcrypt و TOTP اختیاری
- **Workerها:** بررسی اشتراک‌ها، یادآوری، پاک‌سازی نشست‌ها و Jobهای دوره‌ای
- **Reverse Proxy:** Nginx
- **اجرا در Production:** Docker Compose و systemd

## پیش‌نیازهای سرور

- Ubuntu 22.04 یا جدیدتر
- معماری amd64 یا arm64
- دسترسی root یا sudo
- توکن معتبر ربات تلگرام
- شناسه عددی مالک اصلی تلگرام
- پورت 80 و پورت 443 یا پورت سفارشی پنل
- برای SSL دامنه‌ای، یک دامنه معتبر و اتصال DNS به IP عمومی سرور

## نصب سریع روی Ubuntu

پس از انتشار پروژه، سرویس‌ها را روی سرور Ubuntu اجرا کنید:

```bash
curl -fsSL https://raw.githubusercontent.com/Zenvoraa/SocializingBot/main/scripts/install.sh | sudo bash
```

نصب با اجرای bare command فقط دو اطلاعات ضروری را می‌پرسد:

1. توکن ربات تلگرام؛ ورودی مخفی است و در `.env` و `datingbot.conf` با دسترسی `600` ذخیره می‌شود.
2. شناسه عددی Chat/Owner تلگرام؛ این شناسه مالک اصلی ربات می‌شود. نام کاربری ربات مانند `datingbot64445_bot` یا `@botname` وارد نشود؛ فقط numeric Chat ID معتبر است.

پورت پنل به‌طور خودکار `443` است و می‌تواند قبل یا بعد از نصب با متغیر `PANEL_PORT` تغییر کند. دامنه فقط در صورت تنظیم `ACCESS_MODE=domain` لازم است.

نام ربات و ایمیل ادمین به‌صورت خودکار تشخیص یا مقدار پیش‌فرض می‌شوند. رمز ادمین در صورت نبود تنظیمات به‌صورت امن تولید و در `.env` و `.admin-credentials` با دسترسی `600` ذخیره می‌شود.

راهنمای کامل نصب و عیب‌یابی: [INSTALL_FA.md](INSTALL_FA.md)

## دسترسی با IP

در حالت IP، برنامه با HTTPS روی IP سرور اجرا می‌شود. برای IPها معمولاً نمی‌توان گواهی عمومی و معتبر Let's Encrypt دریافت کرد؛ بنابراین نصب‌کننده می‌تواند گواهی خودامضا ایجاد کند.

مرورگر ممکن است درباره گواهی هشداری نشان دهد. برای محیط عمومی توصیه می‌شود از دامنه استفاده شود.

## دسترسی با دامنه و SSL

در حالت دامنه:

1. یک رکورد DNS از دامنه به IP عمومی سرور ایجاد کنید.
2. نام دامنه را در نصب وارد کنید.
3. پورت 80 و پورت انتخابی را در Firewall باز کنید.
4. نصب‌کننده DNS را بررسی می‌کند.
5. Certbot گواهی Let's Encrypt دریافت می‌کند.
6. Nginx به HTTPS هدایت می‌شود.

نمونه:

```text
admin.example.com -> SERVER_PUBLIC_IP
```

## پورت سفارشی

پورت پیش‌فرض پنل `443` است، اما می‌توان پورت دیگری مثل `8443` انتخاب کرد:

```text
https://admin.example.com:8443
```

نصب‌کننده Docker、 Nginx، Firewall و آدرس برنامه را روی همان پورت تنظیم می‌کند.

## دسترسی به پنل

بعد از نصب، آدرس پنل را در خروجی ترمینال یا از مسیر زیر دریافت می‌کنیم:

```text
https://SERVER_IP:443
https://admin.example.com
https://admin.example.com:8443
```

## مدیریت ادمین‌ها

مدیریت ادمین‌ها فقط توسط مالک اصلی قابل استفاده است. برای افزودن ادمین:

1. وارد پنل ادمین شوید.
2. بخش **مدیریت ادمین‌ها** را باز کنید.
3. شناسه عددی تلگرام را وارد کنید.
4. دکمه **افزودن ادمین جدید** را بزنید.

در ربات تلگرام نیز:

```text
/admin
```

مالک اصلی می‌تواند ادمین اضافه یا حذف کند؛ ادمین‌های معمولی نمی‌توانند بخش مدیریت ادمین‌ها را مشاهده یا تغییر دهند.

## پیکربندی امنیتی

فایل محیطی در سرور در مسیر زیر با دسترسی `600` ذخیره می‌شود:

```text
/opt/datingbot/.env
```

اطلاعات مهمی که پیکربندی می‌شوند عبارت‌اند از:

- توکن ربات تلگرام
- شناسه مالک اصلی تلگرام
- ایمیل و رمز اولیه ادمین
- JWT Access و Refresh secrets
- کلید رمزنگاری
- Internal service secret
- Telegram webhook secret
- آدرس MongoDB و Redis

این اطلاعات را هیچ‌گاه داخل Git، README، تصاویر یا لاگ‌ها قرار ندهید.

## به‌روزرسانی

```bash
cd /opt/datingbot
sudo ./scripts/update.sh
```

اسکریپت به‌روزرسانی فایل تنظیمات را نگه می‌دارد، یک پشتیبان MongoDB قبل از به‌روزرسانی می‌گیرد و سرویس‌ها را از ابتدا ریستارت می‌کند.

## پشتیبان‌گیری

```bash
sudo /opt/datingbot/scripts/backup.sh
```

پشتیبان‌ها در مسیر زیر ساخته می‌شوند:

```text
/opt/datingbot/backups/
```

هر پشتیبان می‌تواند شامل MongoDB، فایل‌های آپلودی، تنظیمات و اطلاعات Certbot باشد.

## بازیابی

```bash
sudo /opt/datingbot/scripts/restore.sh /opt/datingbot/backups/TIMESTAMP
```

بازیابی دیتابیس نیازمند تایپ دقیق عبارت `RESTORE` است.

## حذف نصب

```bash
sudo /opt/datingbot/scripts/uninstall.sh
```

به‌طور پیش‌فرض فایل‌ها و سرویس‌ها حذف می‌شوند اما دیتابیس، Redis و فایل‌های آپلودی حفظ می‌شوند. حذف کامل دیتا باید در مرحله جداگانه و با تایید روشن انجام شود.

## بررسی سلامت

```bash
sudo /opt/datingbot/scripts/health-check.sh
sudo docker compose -f /opt/datingbot/docker-compose.prod.yml -f /opt/datingbot/docker-compose.override.yml ps
sudo docker compose -f /opt/datingbot/docker-compose.prod.yml -f /opt/datingbot/docker-compose.override.yml logs --tail=200
```

## عیب‌یابی

- اگر پنل در دسترس نیست، وضعیت nginx و backend را بررسی کنید.
- اگر دامنه کار نمی‌کند، DNS را با IP عمومی سرور تطبیق دهید.
- اگر Certbot خطا می‌دهد، پورت 80 و دسترسی HTTP را بررسی کنید.
- اگر پورت سفارشی کار نمی‌کند، Firewall و تنظیمات Nginx را بررسی کنید.
- اگر ربات پاسخ نمی‌دهد، توکن، name bot و اطلاعات مالک را بررسی کنید.
- اگر دیتابیس متصل نمی‌شود، وضعیت MongoDB و URI تنظیم‌شده را بررسی کنید.

## Ubuntu VPS: Installation, Testing and Updates (English)

The repository for every download and update is fixed to `Zenvoraa/SocializingBot`. The installer does not ask for the GitHub owner or repository name.

### A. Fresh Ubuntu Installation

Clone the repository:

```bash
sudo apt-get update
sudo apt-get install -y git
cd /opt
sudo git clone https://github.com/Zenvoraa/SocializingBot.git datingbot
cd /opt/datingbot
```

Create or update the reusable non-secret configuration:

```bash
sudo cp -n datingbot.conf.example /opt/datingbot/datingbot.conf
sudo nano /opt/datingbot/datingbot.conf
```

At minimum, set secrets through environment variables or create `/opt/datingbot/.env` before running the installer:

```bash
sudo cp -n .env.example /opt/datingbot/.env
sudo nano /opt/datingbot/.env
sudo chmod 600 /opt/datingbot/.env
```

Required `.env` values for a fresh install are:

```text
TELEGRAM_BOT_TOKEN=123456789:replace_with_real_token
MAIN_OWNER_TELEGRAM_ID=your_numeric_chat_id
```

Optional values:

```text
ACCESS_MODE=ip
PANEL_PORT=443
DOMAIN_NAME=
ADMIN_SEED_EMAIL=admin@example.com
TELEGRAM_BOT_USERNAME=
```

Run the non-interactive installer:

```bash
sudo bash /opt/datingbot/scripts/install.sh
```

The installer tracks the resources it creates in the root-owned `/var/lib/datingbot/install-manifest`. It installs Docker only when the Docker CLI is absent, starts the MongoDB/Redis/backend/admin/Nginx/Certbot Compose services, configures the containerized Nginx reverse proxy, creates systemd startup integration, and runs health checks.

Verify the installation:

```bash
cd /opt/datingbot
sudo ./scripts/health-check.sh
sudo docker compose -f docker-compose.prod.yml -f docker-compose.override.yml ps
sudo systemctl status datingbot.service --no-pager
curl -f http://127.0.0.1:4000/api/v1/health/live
```

Open the panel using the address shown by the installer. For IP access, a self-signed HTTPS certificate is normal. For domain access, DNS must point to the server public IP.

### B. Testing the Installer Safely

Run Bash syntax validation:

```bash
bash -n /opt/datingbot/scripts/install.sh
bash -n /opt/datingbot/scripts/update.sh
bash -n /opt/datingbot/scripts/backup.sh
bash -n /opt/datingbot/scripts/restore.sh
bash -n /opt/datingbot/scripts/uninstall.sh
bash -n /opt/datingbot/scripts/health-check.sh
```

Run a safe configuration-only dry run:

```bash
sudo env TELEGRAM_BOT_TOKEN='123456789:replace_with_real_token' MAIN_OWNER_TELEGRAM_ID='your_numeric_chat_id' bash /opt/datingbot/scripts/install.sh --dry-run
```

Test Docker configuration without starting changes:

```bash
cd /opt/datingbot
sudo docker compose -f docker-compose.prod.yml -f docker-compose.override.yml config
```

Test idempotency by running the installer again:

```bash
sudo bash /opt/datingbot/scripts/install.sh
sudo docker compose -f docker-compose.prod.yml -f docker-compose.override.yml ps
```

Idempotency must keep database volumes, `.env`, and existing panel configuration. It must not delete project data.

Before a real restore test, create a backup:

```bash
sudo /opt/datingbot/scripts/backup.sh
```

### C. Updating an Existing Installation

Enter the project directory:

```bash
cd /opt/datingbotB
```

Download the latest code:

```bash
sudo git fetch --prune origin
sudo git pull --ff-only
```

If this installation was downloaded from a release archive rather than cloned with Git, use the official update script:

```bash
sudo ./scripts/update.sh
```

The update script:

- preserves `/opt/datingbot/.env` and `datingbot.conf`
- preserves Docker volumes and user/database data
- creates a MongoDB pre-update backup
- downloads the latest release from `Zenvoraa/SocializingBot`
- rebuilds or pulls containers
- runs the multi-admin database migration
- restarts services
- performs health verification

After updating:

```bash
sudo docker compose -f docker-compose.prod.yml -f docker-compose.override.yml ps
sudo docker compose -f docker-compose.prod.yml -f docker-compose.override.yml logs --tail=200 backend
sudo docker compose -f docker-compose.prod.yml -f docker-compose.override.yml logs --tail=200 admin
sudo ./scripts/health-check.sh
curl -f http://127.0.0.1:4000/api/v1/health/live
```

Do not remove the project directory, `.env`, database volumes, or `nexora_backend_uploads` during a normal update.

### D. Rollback

If a Git clone was used and an update fails:

```bash
cd /opt/datingbot
sudo git log --oneline -10
sudo git checkout PREVIOUS_TAG_OR_COMMIT
sudo docker compose -f docker-compose.prod.yml -f docker-compose.override.yml up -d --build
sudo ./scripts/health-check.sh
```

For release archive installations, restore the pre-update backup directory shown in the update script output:

```bash
sudo env CONFIRM_RESTORE=RESTORE ./scripts/restore.sh /opt/datingbot/backups/PRE_UPDATE_DIRECTORY
```

Restore does not overwrite `.env` unless `RESTORE_ENV=1` is explicitly provided:

```bash
sudo env CONFIRM_RESTORE=RESTORE RESTORE_ENV=1 ./scripts/restore.sh /opt/datingbot/backups/PRE_UPDATE_DIRECTORY
```

### E. Management Commands

| Action | Command |
|---|---|
| Install | `sudo bash /opt/datingbot/scripts/install.sh` |
| Update | `cd /opt/datingbot && sudo ./scripts/update.sh` |
| Restart | `cd /opt/datingbot && sudo docker compose -f docker-compose.prod.yml -f docker-compose.override.yml restart` |
| Stop | `sudo systemctl stop datingbot.service` |
| Start | `sudo systemctl start datingbot.service` |
| Status | `sudo systemctl status datingbot.service --no-pager` |
| Container status | `cd /opt/datingbot && sudo docker compose -f docker-compose.prod.yml -f docker-compose.override.yml ps` |
| Logs | `cd /opt/datingbot && sudo docker compose -f docker-compose.prod.yml -f docker-compose.override.yml logs --tail=200 -f` |
| Backend logs | `cd /opt/datingbot && sudo docker compose -f docker-compose.prod.yml -f docker-compose.override.yml logs --tail=200 -f backend` |
| Backup | `sudo /opt/datingbot/scripts/backup.sh` |
| Restore | `sudo env CONFIRM_RESTORE=RESTORE ./scripts/restore.sh BACKUP_DIRECTORY` |
| Complete uninstall | `sudo /opt/datingbot/scripts/uninstall.sh` |
| Interactive management menu | `curl -fsSL https://raw.githubusercontent.com/Zenvoraa/SocializingBot/main/scripts/manage.sh | sudo bash` |
| Installer with management menu | `sudo bash /opt/datingbot/scripts/install.sh --menu` |

Complete uninstall displays its detected resources and requires typing `UNINSTALL DATINGBOT`. It permanently deletes DatingBot-owned database volumes, uploads, environment secrets, backups, and app-local TLS files. For non-interactive use, set `CONFIRM_UNINSTALL=yes` only after reviewing the script's resource checks.

The uninstaller removes project-labeled Docker resources and tracked resources/packages only. It preserves a pre-existing Docker engine, shared Docker resources and build cache, host Nginx/Node.js/npm, shared package dependencies, SSH firewall access, external certificates, and cron/log files it cannot attribute safely. Legacy installations without a manifest are cleaned only where Docker/systemd ownership can be established; uncertain resources are reported and retained. Any remaining tracked DatingBot resource causes an incomplete exit status rather than a success claim.

### Troubleshooting

Docker containers:

```bash
cd /opt/datingbot
sudo docker compose -f docker-compose.prod.yml -f docker-compose.override.yml ps
sudo docker compose -f docker-compose.prod.yml -f docker-compose.override.yml logs --tail=200
```

Systemd service:

```bash
sudo systemctl status datingbot.service --no-pager
sudo journalctl -u datingbot.service --no-pager -n 200
```

Nginx/container status:

```bash
sudo docker logs nexora-nginx --tail=200
sudo docker logs nexora-backend --tail=200
sudo docker logs nexora-mongodb --tail=200
sudo docker logs nexora-redis --tail=200
```

Check ports and firewall:

```bash
sudo ss -ltnp
sudo ufw status
```

Domain SSL troubleshooting:

```bash
getent ahostsv4 example.com
sudo docker compose -f /opt/datingbot/docker-compose.prod.yml -f /opt/datingbot/docker-compose.override.yml run --rm --entrypoint certbot certbot certificates
curl -I http://example.com/.well-known/acme-challenge/test
```

## مستندات تکمیلی

- [راهنمای کامل فارسی نصب](INSTALL_FA.md)
- [راهنمای انتشار در GitHub](GITHUB_RELEASE.md)
- [سیاست امنیتی](SECURITY.md)
- [معماری و دیتابیس](docs/DATABASE.md)
- [استقرار و Deployment](docs/DEPLOYMENT.md)
- [امنیت فنی](docs/SECURITY.md)
- [راهنمای تست](docs/TESTING.md)
- [پشتیبان و بازیابی](docs/BACKUP-RESTORE.md)

## مجوز پروژه

در مخزن فعلی License اضافه نشده است، چون وضعیت مالکیت کدها و مجوز کتابخانه‌های third-party باید پیش از انتشار عمومی بررسی و تأیید شود.

</div>
