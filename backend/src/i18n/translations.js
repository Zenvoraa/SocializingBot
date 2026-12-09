'use strict';

const translations = {
  en: {
    choose_language: 'Please choose your language:',
    language_changed: '✅ Language changed to English.',
    language: '🌐 Language',
    welcome: '🎉 Welcome to <b>Nexora</b>!',
    welcome_back: '👋 Welcome back to <b>Nexora</b>, {name}! ',
    choose_option: 'Choose an option below:',
    profile: '👤 My Profile', discover: '🔍 Discover People', random_chat: '🎲 Random Chat',
    matches: '💘 My Matches', messages: '💬 Messages', wallet: '👛 Wallet',
    buy_coins: '🪙 Buy Coins', vip: '👑 VIP Membership', gifts: '🎁 Virtual Gifts',
    referrals: '🤋 Referral Program', rewards: '🎁 Daily Rewards', notifications: '🔔 Notifications',
    settings: '⚙️ Settings', help: '❓ Help & Support', main_menu: '🏠 Main Menu',
    online_status: '👁️ Online Status', hidden: 'Hidden', visible: 'Visible', show_city: '📍 Show City',
    direct_messages: '💬 Direct Messages', allow_gifts: '🎁 Allow Gifts', match_alerts: '💘 Match Alerts',
    message_alerts: '💌 Message Alerts', gift_alerts: '🎁 Gift Alerts', promo_alerts: '📢 Promo Alerts',
    on: 'On', off: 'Off', delete_account: '🗑️ Delete Account', updated: 'Updated',
    consent_title: '🛡️ <b>Welcome to Nexora Dating & Social Connection</b>',
    accept_terms: '✅ I Accept Terms & Confirm 18+', privacy: '📄 Read Privacy Summary',
    consent_instructions: 'Before continuing, you must:\n1. Accept our Terms of Service & Privacy Policy.\n2. Confirm that you are at least 18 years old.',
    privacy_summary: '🔒 <b>Privacy & Safety</b>\n\n• Only verified adults (18+) can access dating features.\n• Your Telegram username & phone number are never disclosed.\n• Optional profile photos are hosted by Telegram and may be shown to eligible members viewing your profile.\n• You can pause visibility or delete your account in Settings.',
    invalid_birth_year: '❌ Please enter a valid 4-digit birth year confirming age {min}-{max}.',
    adult_verified: '✅ Adult eligibility verified!',
    invalid_display_name: '❌ Display name must be between 2 and 60 characters.',
    invalid_age: '❌ Age must be between {min} and {max}.',
    invalid_city: '❌ Please enter a valid city name (2–80 characters).',
    invalid_bio: '❌ Biography must be between 10 and 500 characters.',
    invalid_interests: '❌ Please enter at least one interest.',
    invalid_age_range_format: '❌ Please use the format <code>20-35</code>.',
    invalid_age_range: '❌ Age range must be within {min}-{max}.',
    photo_prompt: '📸 <b>Profile photo (optional)</b>\n\nSend one photo to show on your profile. It may be visible to other eligible members who view your profile. Your photo is kept by Telegram; this bot stores only Telegram’s file reference.\n\nIf you do not want to add a photo, tap Skip.',
    photo_required: 'Please send a photo or tap “Skip photo” to continue.',
    birth_year: '🪪 <b>Adult Age Verification</b>\n\nPlease enter your <b>4-digit birth year</b> (e.g. <code>1996</code>, between {min} and {max}):',
    display_name: '✏️ Step 1/8: What <b>display name</b> should appear on your profile?',
    gender: '🧬 Step 2/8: Select your <b>gender</b>:', male: '👨 Male', female: '👩 Female', non_binary: '🧑 Non-binary',
    preferred_gender: '💘 Step 3/8: Who are you interested in meeting?', men: '👨 Men', women: '👩 Women', everyone: '✨ Everyone',
    age: '🎂 Step 4/8: Confirm your <b>age</b> ({min}-{max}):', city: '📍 Step 5/8: Enter your <b>city</b>:',
    bio: '📝 Step 6/8: Write a short <b>biography</b> (at least 10 characters):',
    interests: '🎯 Step 7/8: Send your <b>interests</b> separated by commas (e.g. <code>music, coffee, travel</code>):',
    preferred_age: '🎚️ Final Step: Enter your preferred partner <b>age range</b> (e.g. <code>20-35</code>):',
    profile_completed: '🎉 <b>Profile completed!</b> You now have full access to Nexora.',
    no_profile: 'You do not have a profile yet. Send /start to complete setup.',
    admin_panel: '🛡️ Admin Panel', admin_management: '🛑 Admin Management', add_admin: '➕ Add New Admin',
    remove_admin: '🗑️ Remove Admin', confirm_removal: '✅ Confirm Removal', admin_added: '✅ Admin Added Successfully',
    admin_revoked: '✅ Admin Access Revoked', numeric_telegram_id: 'Telegram Numeric ID',
  },
  fa: {
    choose_language: 'لطفاً زبان خود را انتخاب کنید:',
    language_changed: '✅ زبان به فارسی تغییر کرد.',
    language: '🌐 زبان',
    welcome: '🎉 به <b>نکسورا</b> خوش آمدید!',
    welcome_back: '👋 {name} عزیز، به <b>نکسورا</b> خوش آمدید! ',
    choose_option: 'یکی از گزینه‌های زیر را انتخاب کنید:',
    profile: '👤 پروفایل من', discover: '🔍 کشف افراد', random_chat: '🎲 گفتگوی تصادفی',
    matches: '💘 هم‌تطابق‌های من', messages: '💬 پیام‌ها', wallet: '👛 کیف پول',
    buy_coins: '🪙 خرید سکه', vip: '👑 عضویت ویژه', gifts: '🎁 هدیه‌های مجازی',
    referrals: '🤝 برنامه دعوت دوستان', rewards: '🎁 پاداش روزانه', notifications: '🔔 اعلان‌ها',
    settings: '⚙️ تنظیمات', help: '❓ راهنما و پشتیبانی', main_menu: '🏠 منوی اصلی',
    online_status: '👁️ وضعیت آنلاین', hidden: 'پنهان', visible: 'نمایش داده‌شده', show_city: '📍 نمایش شهر',
    direct_messages: '💬 پیام‌های مستقیم', allow_gifts: '🎁 اجازه هدیه', match_alerts: '💘 اعلان هم‌تطابق',
    message_alerts: '💌 اعلان پیام', gift_alerts: '🎁 اعلان هدیه', promo_alerts: '📢 اعلان تبلیغاتی',
    on: 'روشن', off: 'خاموش', delete_account: '🗑️ حذف حساب', updated: 'به‌روزرسانی شد',
    consent_title: '🛡️ <b>به دوستیابی و ارتباط اجتماعی نکسورا خوش آمدید</b>',
    accept_terms: '✅ پذیرش شرایط و تأیید ۱۸ سالگی', privacy: '📄 خلاصه حریم خصوصی',
    consent_instructions: 'برای ادامه، باید موارد زیر را انجام دهید:\n۱. شرایط استفاده و سیاست حفظ حریم خصوصی را بپذیرید.\n۲. تأیید کنید که حداقل ۱۸ سال دارید.',
    privacy_summary: '🔒 <b>حریم خصوصی و ایمنی</b>\n\n• فقط بزرگسالان تأییدشده (۱۸ سال به بالا) به قابلیت‌های آشنایی دسترسی دارند.\n• نام کاربری و شماره تلفن تلگرام شما در اختیار دیگران قرار نمی‌گیرد.\n• عکس اختیاری پروفایل در تلگرام نگهداری می‌شود و ممکن است برای اعضای واجد شرایط نمایش داده شود.\n• هر زمان بخواهید می‌توانید نمایش پروفایل را متوقف یا حساب خود را از بخش تنظیمات حذف کنید.',
    invalid_birth_year: '❌ لطفاً سال تولد چهاررقمی معتبری وارد کنید که سن {min} تا {max} سال را تأیید کند.',
    adult_verified: '✅ شرایط سنی بزرگسال تأیید شد!',
    invalid_display_name: '❌ نام نمایشی باید بین ۲ تا ۶۰ نویسه باشد.',
    invalid_age: '❌ سن باید بین {min} تا {max} سال باشد.',
    invalid_city: '❌ لطفاً نام شهر معتبری وارد کنید (۲ تا ۸۰ نویسه).',
    invalid_bio: '❌ معرفی‌نامه باید بین ۱۰ تا ۵۰۰ نویسه باشد.',
    invalid_interests: '❌ لطفاً دست‌کم یک مورد از علایق خود را وارد کنید.',
    invalid_age_range_format: '❌ لطفاً بازه سنی را با قالب <code>20-35</code> وارد کنید.',
    invalid_age_range: '❌ بازه سنی باید بین {min} تا {max} باشد.',
    photo_prompt: '📸 <b>عکس پروفایل (اختیاری)</b>\n\nیک عکس برای نمایش در پروفایل خود ارسال کنید. این عکس ممکن است برای اعضای واجد شرایطی که پروفایل شما را می‌بینند نمایش داده شود. عکس شما در تلگرام نگهداری می‌شود و ربات فقط شناسه فایل تلگرام را ذخیره می‌کند.\n\nاگر نمی‌خواهید عکس اضافه کنید، گزینه «رد کردن عکس» را بزنید.',
    photo_required: 'لطفاً یک عکس ارسال کنید یا برای ادامه گزینه «رد کردن عکس» را بزنید.',
    birth_year: '🪪 <b>تأیید سن بزرگسال</b>\n\n<b>سال تولد چهار رقمی</b> خود را وارد کنید (مثلاً <code>1996</code>، بین {min} و {max}):',
    display_name: '✏️ گام ۱ از ۸: چه <b>نام نمایشی</b> برای پروفایل شما نمایش داده شود؟',
    gender: '🧬 گام ۲ از ۸: <b>جنسیت</b> خود را انتخاب کنید:', male: '👨 مرد', female: '👩 زن', non_binary: '🧑 غیردودویی',
    preferred_gender: '💘 گام ۳ از ۸: ترجیح می‌دهید با چه جنسیتی آشنا شوید؟', men: '👨 مردان', women: '👩 زنان', everyone: '✨ همه',
    age: '🎂 گام ۴ از ۸: <b>سن</b> خود را تأیید کنید ({min} تا {max}):', city: '📍 گام ۵ از ۸: <b>شهر</b> خود را وارد کنید:',
    bio: '📝 گام ۶ از ۸: یک <b>معرفی کوتاه</b> بنویسید (حداقل ۱۰ نویسه):',
    interests: '🎯 گام ۷ از ۸: علایق خود را با ویرگول جدا کنید (مثلاً <code>موسیقی، قهوه، سفر</code>):',
    preferred_age: '🎚️ گام پایانی: بازه سنی موردنظر خود را وارد کنید (مثلاً <code>20-35</code>):',
    profile_completed: '🎉 <b>پروفایل تکمیل شد!</b> اکنون به تمام امکانات نکسورا دسترسی دارید.',
    no_profile: 'هنوز پروفایل ندارید. برای تکمیل اطلاعات /start را ارسال کنید.',
    admin_panel: '🛡️ پنل ادمین', admin_management: '🛑 مدیریت ادمین‌ها', add_admin: '➕ افزودن ادمین جدید',
    remove_admin: '🗑️ حذف ادمین', confirm_removal: '✅ تأیید حذف', admin_added: '✅ ادمین با موفقیت اضافه شد',
    admin_revoked: '✅ دسترسی ادمین لغو شد', numeric_telegram_id: 'شناسه عددی تلگرام',
  },
};

const faBotText = {
  'Welcome back to': 'خوش برگشتید به', 'Choose an option below': 'یکی از گزینه‌های زیر را انتخاب کنید',
  'My Profile': 'پروفایل من', 'Discover People': 'کشف افراد', 'Random Chat': 'گفتگوی تصادفی',
  'My Matches': 'هم‌تطابق‌های من', 'Messages': 'پیام‌ها', 'Wallet': 'کیف پول',
  'Buy Coins': 'خرید سکه', 'VIP Membership': 'عضویت ویژه', 'Virtual Gifts': 'هدیه‌های مجازی',
  'Referral Program': 'برنامه دعوت دوستان', 'Daily Rewards': 'پاداش‌های روزانه', 'Notifications': 'اعلان‌ها',
  'Settings': 'تنظیمات', 'Help & Support': 'راهنما و پشتیبانی', 'Main Menu': 'منوی اصلی',
  'Edit Name': 'ویرایش نام', 'Edit Bio': 'ویرایش معرفی',
  'Change Profile Photo': 'تغییر عکس پروفایل',
  'Profile photo (optional)': 'عکس پروفایل (اختیاری)',
  'Send one photo to show on your profile.': 'یک عکس برای نمایش در پروفایلتان ارسال کنید.',
  'It may be visible to other eligible members who view your profile.': 'این عکس ممکن است برای اعضای واجد شرایطی که پروفایل شما را می‌بینند نمایش داده شود.',
  'Your photo is kept by Telegram; this bot stores only Telegram’s file reference.': 'عکس شما در تلگرام نگهداری می‌شود؛ ربات فقط شناسه فایل تلگرام را ذخیره می‌کند.',
  'If you do not want to add a photo, tap Skip.': 'اگر نمی‌خواهید عکسی اضافه کنید، گزینه رد کردن را بزنید.',
  'Skip photo': 'رد کردن عکس',
  'Send one new profile photo.': 'یک عکس جدید برای پروفایل ارسال کنید.',
  'It will be shown to eligible members viewing your profile.': 'این عکس برای اعضای واجد شرایطی که پروفایل شما را مشاهده می‌کنند نمایش داده می‌شود.',
  'Remove current photo': 'حذف عکس فعلی',
  'Profile photo removed.': 'عکس پروفایل حذف شد.',
  'Please send a photo or tap “Skip photo” to continue.': 'برای ادامه، عکس بفرستید یا گزینه «رد کردن عکس» را انتخاب کنید.',
  'Optional profile photos are hosted by Telegram and may be shown to eligible members viewing your profile.': 'عکس‌های اختیاری پروفایل در تلگرام نگهداری می‌شوند و ممکن است برای اعضای واجد شرایطی که پروفایل شما را می‌بینند نمایش داده شوند.',
  'Change City': 'تغییر شهر', 'Edit Interests': 'ویرایش علایق', 'Match Prefs': 'ترجیحات همسر',
  'Boost Profile': 'تقویت پروفایل', 'Pause Visibility': 'مکث نمایش', 'Resume Visibility': 'فعال‌سازی نمایش',
  'Delete Account': 'حذف حساب', 'Cancel': 'انصراف', 'Yes, Delete My Account': 'بله، حساب من حذف شود',
  'Like': 'پسندیدن', 'Skip': 'رد کردن', 'Block': 'مسدود کردن', 'Report': 'گزارش', 'Report User': 'گزارش کاربر',
  'It’s a Match!': 'هم‌تطابق ایجاد شد!', 'You can now message each other privately.': 'اکنون می‌توانید خصوصی با هم گفتگو کنید.',
  'Open Chat': 'باز کردن گفتگو', 'Keep Discovering': 'ادامه کشف', 'You have no matches yet. Start discovering profiles!': 'هنوز هم‌تطابقی ندارید. کشف پروفایل‌ها را شروع کنید.',
  'Discover People': 'کشف افراد', 'Try Random Chat': 'گفتگوی تصادفی را امتحان کنید',
  'You do not have a profile yet. Send /start to complete setup.': 'هنوز پروفایل ندارید. برای تکمیل اطلاعات /start را ارسال کنید.',
  'The gift store is currently empty.': 'فروشگاه هدیه در حال حاضر خالی است.',
  'Virtual Gift Store': 'فروشگاه هدیه‌های مجازی', 'Send Gift to a Match': 'ارسال هدیه به هم‌تطابق',
  'Received Gifts': 'هدیه‌های دریافت‌شده', 'Sent Gifts': 'هدیه‌های ارسال‌شده', 'Choose a match to send a gift to': 'هم‌تطابقی را برای ارسال هدیه انتخاب کنید',
  'Conversation not found.': 'گفتگو پیدا نشد.', 'No messages yet. Send the first message below!': 'هنوز پیامی نیست. اولین پیام را ارسال کنید!',
  'Type your message or send a photo/voice/document to reply directly.': 'پیام خود را تایپ کنید یا عکس، ویس یا سند ارسال کنید.',
  'Send Gift': 'ارسال هدیه', 'Refresh': 'به‌روزرسانی', 'Delete Chat': 'حذف گفتگو', 'Conversations': 'گفتگوها',
  'You have no private conversations yet. Match with someone first!': 'هنوز گفتگوی خصوصی ندارید. ابتدا با کسی هم‌تطابق شوید!',
  'Searching for a compatible partner...': 'در حال جستجوی همدم مناسب...',
  'You are in the matchmaking queue.': 'شما در صف هم‌تطابق هستید.',
  'Connected to a Random Chat partner!': 'به یک همدم گفتگوی تصادفی وصل شدید!',
  'Random Chat Match Found!': 'همدم گفتگوی تصادفی پیدا شد!',
  'Send text, photos, or voice messages here to chat anonymously.': 'برای گفتگو ناشناس، متن، عکس یا ویس ارسال کنید.',
  'Send text, photos, or voice messages here to start chatting.': 'برای شروع گفتگو، متن، عکس یا ویس ارسال کنید.',
  'Meet someone new anonymously!': 'ناشناس با فردی جدید آشنا شوید!',
  'Connection fee': 'هزینه اتصال', 'charged ONLY after a successful match': 'فقط پس از هم‌تطابق موفق دریافت می‌شود',
  'Failed or cancelled searches cost': 'جستجوهای ناموفق یا لغو‌شده', '0 coins': '۰ سکه',
  'Start Random Chat': 'شروع گفتگوی تصادفی', 'Leave Queue': 'خروج از صف', 'You left the random chat queue. Zero coins were charged.': 'از صف گفتگوی تصادفی خارج شدید. هیچ سکه‌ای کسر نشد.',
  'Find Another': 'فرد دیگری پیدا کن', 'Find Another Match': 'همدم دیگری پیدا کن', 'End Chat': 'پایان گفتگو',
  'Send Connection Request': 'ارسال درخواست ارتباط', 'Open Private Chat': 'باز کردن گفتگوی خصوصی',
  'Privacy, Notification & Account Settings': 'تنظیمات حریم خصوصی، اعلان‌ها و حساب',
  'Settings': 'تنظیمات', 'Notification & Account Settings': 'اعلان‌ها و تنظیمات حساب',
  'Tap any toggle below to update': 'برای تغییر هر گزینه روی آن لمس کنید',
  'Privacy setting updated.': 'تنظیمات حریم خصوصی به‌روزرسانی شد.',
  'Notification preference updated.': 'تنظیمات اعلان به‌روزرسانی شد.',
  'You have no notifications yet.': 'هنوز اعلان ندارید.', 'Notifications': 'اعلان‌ها', 'Unread': 'خوانده‌نشده',
  'Mark All as Read': 'علامت‌گذاری همه به‌عنوان خوانده‌شده', 'All notifications marked as read.': 'همه اعلان‌ها خوانده‌شده علامت‌گذاری شدند.',
  'Help & Support': 'راهنما و پشتیبانی', '18+ Safety': 'ایمنی برای ۱۸ سال به بالا', 'Payments': 'پرداخت‌ها', 'Privacy': 'حریم خصوصی', 'Moderation': 'نظارت',
  'Only verified adults may access matchmaking and chat.': 'فقط بزرگسالان تأییدشده می‌توانند هم‌تطابق و گفتگو را استفاده کنند.',
  'Manual bank transfers require admin verification before crediting coins.': 'واریزهای بانکی دستی پیش از شارژ سکه نیازمند تأیید مدیر هستند.',
  'Your Telegram username and phone number are never shown to matches.': 'نام کاربری و شماره تلفن تلگرام شما هرگز به هم‌تطابق‌ها نشان داده نمی‌شود.',
  'Use Block/Report buttons inside profiles, random chat, or conversations at any time.': 'در هر زمان می‌توانید از دکمه‌های مسدود کردن یا گزارش در پروفایل‌ها و گفتگوها استفاده کنید.',
  'Use /menu to return to the main menu anytime.': 'برای بازگشت به منوی اصلی هر زمان /menu را ارسال کنید.',
  'Report session expired.': 'جلسه گزارش منقضی شد.', 'Briefly describe what happened': 'به‌طور کوتاه توضیح دهید چه اتفاقی افتاده است',
  'Spam': 'هرزنامه', 'Harassment': 'آزار و اذیت', 'Inappropriate': 'نامناسب', 'Scam / Fraud': 'کلاهبرداری',
  'Fake Profile': 'پروفایل جعلی', 'Underage Risk': 'احتمال زیر سن قانونی', 'Report submitted successfully.': 'گزارش با موفقیت ثبت شد.',
  'Your Wallet': 'کیف پول شما', 'Coin Store': 'فروشگاه سکه', 'No coin packages are currently active.': 'در حال حاضر بسته سکه‌ای فعال نیست.',
  'Transaction History': 'تاریخچه تراکنش‌ها', 'Payment Status': 'وضعیت پرداخت', 'Manual Recharge': 'شارژ دستی',
  'No transactions recorded yet.': 'هنوز تراکنشی ثبت نشده است.', 'Recent Transactions': 'تراکنش‌های اخیر',
  'Package is no longer available.': 'این بسته دیگر در دسترس نیست.', 'Buy with Fiat Balance': 'خرید با موجودی ریالی',
  'Manual Bank Transfer': 'واریز بانکی دستی', 'Back to Store': 'بازگشت به فروشگاه', 'Selected package not found.': 'بسته انتخاب‌شده پیدا نشد.',
  'Manual Bank Transfer Instructions': 'راهنمای واریز بانکی دستی', 'Step 1/2': 'گام ۱ از ۲',
  'bank transfer reference number': 'شماره پیگیری واریز بانکی', 'No active payment draft found.': 'پیش‌نویس پرداخت فعالی یافت نشد.',
  'Send your new': 'ارسال کنید', 'Profile updated!': 'پروفایل به‌روزرسانی شد!',
  'Now send your preferred age range': 'اکنون بازه سنی موردنظر خود را ارسال کنید',
  'Your profile is now boosted for 24 hours!': 'پروفایل شما برای ۲۴ ساعت تقویت شد!',
  'Your profile visibility is now paused.': 'نمایش پروفایل شما اکنون مکث شده است.', 'Your profile is visible again!': 'پروفایل شما دوباره قابل مشاهده است.',
  'Delete Account?': 'حذف حساب؟', 'This action permanently deactivates your account and hides your profile from all members.': 'این عملیات حساب شما را برای همیشه غیرفعال و پروفایل شما را از همه کاربران پنهان می‌کند.',
  'Your account has been deleted. Send /start if you ever choose to register again.': 'حساب شما حذف شد. برای ثبت‌نام دوباره /start را ارسال کنید.',
  'Online Status': 'وضعیت آنلاین', 'Show City': 'نمایش شهر', 'Visible': 'نمایش داده‌شده', 'Hidden': 'پنهان',
  'Direct Messages': 'پیام‌های مستقیم', 'Allow Gifts': 'اجازه هدیه', 'Match Alerts': 'اعلان هم‌تطابق',
  'Message Alerts': 'اعلان پیام', 'Gift Alerts': 'اعلان هدیه', 'Promo Alerts': 'اعلان تبلیغاتی',
  'On': 'روشن', 'Off': 'خاموش', 'Updated': 'به‌روزرسانی شد', 'All marked read': 'همه خوانده‌شده علامت خورد',
  'This reward has already been claimed': 'این پاداش قبلاً دریافت شده است', 'Referral Reward Earned!': 'پاداش دعوت دریافت شد!',
  "It's a Match!": 'هم‌تطابق ایجاد شد!',
  'You have a new mutual match. Start a conversation now!': 'یک هم‌تطابق دوطرفه جدید دارید. اکنون گفتگو را شروع کنید!',
  'Someone liked you back! Start a conversation now.': 'شخصی نیز شما را پسندیده است! اکنون گفتگو را شروع کنید.',
  'Special Connection Request': 'درخواست ارتباط ویژه',
  'Someone sent you a special introduction request!': 'یک نفر برای شما درخواست معرفی ویژه ارسال کرده است!',
  'Connection Request Accepted': 'درخواست ارتباط پذیرفته شد',
  'Your special connection request was accepted!': 'درخواست ارتباط ویژه شما پذیرفته شد!',
  'New Private Message': 'پیام خصوصی جدید', 'Sent a': 'ارسال‌شده:', 'attachment': 'پیوست',
  'Your invited friend completed registration and verification. You earned': 'دوست دعوت‌شده شما ثبت‌نام و تأیید را تکمیل کرد. شما دریافت کردید',
  'coins!': 'سکه!',
  'Daily check-in reward': 'پاداش حضور روزانه', 'Profile completion reward': 'پاداش تکمیل پروفایل',
  'Promotional campaign reward': 'پاداش کمپین تبلیغاتی', 'Reward claimed': 'پاداش دریافت شد',
  'VIP Membership': 'عضویت ویژه', 'Current Status': 'وضعیت فعلی', 'Standard Member': 'عضو عادی', 'ACTIVE': 'فعال',
  'Available Plans': 'طرح‌های موجود', 'Subscription History': 'تاریخچه اشتراک',
  'Referral Program': 'برنامه دعوت دوستان', 'Recent Referrals': 'دعوت‌های اخیر', 'Status': 'وضعیت', 'coins': 'سکه',
  'Please enter': 'لطفاً وارد کنید', 'Please send': 'لطفاً ارسال کنید', 'Please use': 'لطفاً استفاده کنید',
  'Please enter a valid': 'لطفاً یک مقدار معتبر وارد کنید', 'Display name must be': 'نام نمایشی باید باشد',
  'Age must be': 'سن باید باشد', 'Biography must be': 'زندگی‌نامه باید باشد', 'Please enter at least one interest': 'لطفاً حداقل یک علاقه وارد کنید',
  'Adult eligibility verified!': 'شایستگی سن بزرگسال تأیید شد!', 'Profile completed!': 'پروفایل تکمیل شد!',
  'Invalid': 'نامعتبر', 'Error': 'خطا', 'Success': 'موفقیت', 'Failed': 'ناموفق', 'Not found': 'پیدا نشد',
};

function translateBotText(languageCode, text) {
  const language = normalizeLanguage(languageCode);
  if (language !== 'fa') return text;
  let value = String(text || '');
  for (const [english, persian] of Object.entries(faBotText)) {
    if (value.includes(english)) value = value.replaceAll(english, persian);
  }
  return value;
}

function localizeTelegramMarkup(languageCode, extra) {
  if (normalizeLanguage(languageCode) !== 'fa' || !extra) return extra;
  if (Array.isArray(extra)) return extra;
  const copy = { ...extra };
  if (typeof copy.caption === 'string') copy.caption = translateBotText(languageCode, copy.caption);
  if (copy.reply_markup?.inline_keyboard) {
    copy.reply_markup = { ...copy.reply_markup, inline_keyboard: copy.reply_markup.inline_keyboard.map((row) => row.map((button) => ({ ...button, text: translateBotText(languageCode, button.text) }))) };
  }
  return copy;
}

function normalizeLanguage(languageCode) {
  const value = String(languageCode || '').toLowerCase();
  return value === 'fa' || value.startsWith('fa-') || value.startsWith('fa_') ? 'fa' : 'en';
}

function getLanguage(ctxOrUser) {
  const code = ctxOrUser?.state?.dbUser?.languageCode || ctxOrUser?.languageCode || 'en';
  return normalizeLanguage(code);
}

function t(languageOrCtx, key, vars = {}) {
  const language = typeof languageOrCtx === 'string' ? normalizeLanguage(languageOrCtx) : getLanguage(languageOrCtx);
  let text = translations[language]?.[key] ?? translations.en[key] ?? key;
  for (const [name, value] of Object.entries(vars)) {
    text = text.replaceAll(`{${name}}`, String(value));
  }
  return text;
}

module.exports = { translations, normalizeLanguage, getLanguage, t, translateBotText, localizeTelegramMarkup };
