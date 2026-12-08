# راهنمای نصب دیتینگ‌بات روی Ubuntu

این پروژه شامل Backend Node.js، ربات تلگرام، MongoDB، Redis، پنل مدیریتی Next.js و Nginx است.

## پیش‌نیازهای سرور

- Ubuntu 22.04 یا جدیدتر
- معماری amd64 یا arm64
- دسترسی root یا sudo
- پورت‌های TCP 22 و 80
- پورت انتخابی پنل، پیش‌فرض 443
- توکن ربات تلگرام از BotFather
- شناسه عددی مالک اصلی تلگرام

## نصب تک‌خطی

پس از انتشار پروژه در GitHub و قرار گرفتن نصب‌کننده روی شاخه اصلی:

```bash
curl -fsSL https://raw.githubusercontent.com/Zenvoraa/SocializingBot/main/scripts/install.sh | sudo bash
```

مخزن GitHub ثابت پروژه `Zenvoraa/SocializingBot` است و نیازی به وارد کردن نام مخزن نیست.

نصب‌کننده این موارد را در ترمینال می‌پرسد:

- نام برنامه (پیش‌فرض `Nexora`)
- پورت پنل (پیش‌فرض `443`، قابل تغییر)
- استفاده از دامنه یا IP
- نام دامنه، در صورت انتخاب حالت دامنه
- دریافت گواهی HTTPS رایگان Let's Encrypt با Certbot (اختیاری؛ پیش‌فرض فعال برای دامنه)
- توکن ربات تلگرام (ورودی مخفی)
- شناسه عددی مالک اصلی تلگرام

نام کاربری ربات از طریق Telegram API تشخیص داده می‌شود. رمز اولیه ادمین در صورت نیاز به‌صورت امن تولید می‌شود. در حالت دامنه بدون گواهی، دسترسی HTTP خواهد بود؛ در حالت IP، گواهی خودامضای HTTPS ساخته می‌شود.

## حالت دسترسی با IP

اگر پنل فقط با IP سرور قابل دسترس باشد، سیستم یک گواهی خودامضای HTTPS می‌سازد. مرورگر ممکن است هشدار گواهینامه نشان دهد؛ این حالت گواهی عمومی و معتبر Let's Encrypt ندارد.

## حالت دسترسی با دامنه

دامنه باید قبلاً به IP عمومی سرور متصل باشد. مثال DNS:

```text
admin.example.com A SERVER_PUBLIC_IP
```

نصب‌کننده DNS را بررسی می‌کند. اگر هنگام نصب دریافت گواهی را تأیید کرده باشی، Certbot گواهی Let's Encrypt را می‌گیرد و Nginx از HTTPS استفاده می‌کند. تمدید گواهی نیز به‌صورت خودکار انجام می‌شود. اگر دریافت گواهی را رد کنی، دامنه با HTTP روی پورت انتخابی در دسترس خواهد بود.

## پورت سفارشی

پورت 443 پیش‌فرض است. اگر پورت 8443 انتخاب شود، آدرس پنل به صورت زیر خواهد بود:

```text
https://admin.example.com:8443
```

نصب‌کننده پورت Docker، Nginx، Firewall و آدرس برنامه را هماهنگ تنظیم می‌کند.

## بررسی نصب

```bash
cd /opt/datingbot
sudo ./scripts/health-check.sh
sudo docker compose -f docker-compose.prod.yml -f docker-compose.override.yml ps
```

## به‌روزرسانی امن

```bash
cd /opt/datingbot
sudo ./scripts/update.sh
```

قبل از به‌روزرسانی، فایل `.env` و dump MongoDB در پوشه `backups` نگهداری می‌شود.

## پشتیبان‌گیری

```bash
sudo /opt/datingbot/scripts/backup.sh
```

پشتیبان شامل MongoDB، آپلودها، فایل `.env` و تنظیمات Certbot است.

## بازیابی

```bash
sudo /opt/datingbot/scripts/restore.sh /opt/datingbot/backups/TIMESTAMP
```

بازیابی دیتابیس نیازمند تایپ دقیق `RESTORE` است.

## حذف نصب

```bash
sudo /opt/datingbot/scripts/uninstall.sh
```

حذف کامل، منابع شناسایی‌شده DatingBot از جمله کانتینرها، Volumeهای دیتابیس و آپلودها، سرویس systemd، قوانین Firewall ثبت‌شده و فایل‌های برنامه را حذف می‌کند. در پایان، نتیجه با پیام `UNINSTALL SUCCESSFUL` یا `UNINSTALL FAILED` نمایش داده می‌شود؛ در صورت شکست بررسی نهایی، کد خروج غیرصفر خواهد بود. ابتدا فهرست منابع نمایش داده می‌شود و برای ادامه باید عبارت `UNINSTALL DATINGBOT` را وارد کنید؛ داده‌های دیتابیس، آپلودها، فایل‌های پشتیبان و اسرار محیطی به‌طور دائمی حذف خواهند شد.

نصب‌کننده مالکیت منابع را در `/var/lib/datingbot/install-manifest` با دسترسی محدود ثبت می‌کند. Docker یا منابع مشترک/ازپیش‌موجود، Nginx میزبان، گواهی‌های خارج از پوشه برنامه و قوانین SSH حذف نمی‌شوند. اگر مالکیت منبعی قابل اثبات نباشد، اسکریپت آن را حفظ و دلیل را گزارش می‌کند.

## عیب‌یابی

```bash
sudo docker compose -f /opt/datingbot/docker-compose.prod.yml -f /opt/datingbot/docker-compose.override.yml logs --tail=200
sudo ufw status
sudo systemctl status datingbot.service
```

اگر SSL دامنه کار نمی‌کند، پورت 80 از اینترنت قابل دسترس باشد، DNS درست باشد، دامنه تایپی اشتباه نداشته باشد و سرویس nginx اجرا شده باشد.
