export const translations = {
  en: {
    overview: 'Overview', users: 'Users', payments: 'Payments', wallets: 'Wallets & Ledger', coins: 'Coins & Pricing',
    subscriptions: 'VIP Subscriptions', gifts: 'Virtual Gifts', referrals: 'Referrals', moderation: 'Moderation',
    analytics: 'Analytics', settings: 'Settings & RBAC', sign_out: 'Sign Out', admin_console: 'Admin Console',
    admin_navigation: 'Admin Navigation', language: 'Language', login: 'Sign In', email: 'Email Address', password: 'Password',
    executive_overview: 'Executive Overview', platform_operations: 'Platform Operations', loading: 'Loading...', search: 'Search',
  },
  fa: {
    overview: 'نمای کلی', users: 'کاربران', payments: 'پرداخت‌ها', wallets: 'کیف پول‌ها و دفتر کل', coins: 'سکه‌ها و قیمت‌گذاری',
    subscriptions: 'اشتراک‌های ویژه', gifts: 'هدیه‌های مجازی', referrals: 'دعوت دوستان', moderation: 'مدیریت نظارت',
    analytics: 'تحلیل‌ها', settings: 'تنظیمات و سطح دسترسی', sign_out: 'خروج', admin_console: 'کنسول مدیریت',
    admin_navigation: 'ناوبری مدیریت', language: 'زبان', login: 'ورود', email: 'آدرس ایمیل', password: 'رمز عبور',
    executive_overview: 'نمای کلی مدیریتی', platform_operations: 'عملیات پلتفرم', loading: 'در حال بارگذاری...', search: 'جستجو',
  },
};

export function normalizeLanguage(value) {
  const code = String(value || '').toLowerCase();
  return code === 'fa' || code.startsWith('fa-') || code.startsWith('fa_') ? 'fa' : 'en';
}

export function t(language, key) {
  const lang = normalizeLanguage(language);
  return translations[lang]?.[key] ?? translations.en[key] ?? key;
}

const faText = {
  'Overview': 'نمای کلی', 'Executive Overview': 'نمای کلی مدیریتی', 'Platform Operations': 'عملیات پلتفرم',
  'Real-time metrics aggregated directly from MongoDB and Redis.': 'شاخص‌های لحظه‌ای استخراج‌شده مستقیم از MongoDB و Redis.',
  'API': 'API', 'DB': 'پایگاه داده', 'Redis': 'ردیس', 'Active Users (24h)': 'کاربران فعال (۲۴ ساعت)',
  'Total Users': 'کل کاربران', 'Online Now': 'اکنون آنلاین', 'New Today': 'جدید امروز', 'Active VIP': 'اشتراک ویژه فعال',
  'Total Matches': 'کل هم‌تطابق‌ها', 'Active Chats': 'گفتگوهای فعال', 'Total Revenue': 'کل درآمد',
  'Coins Sold': 'سکه‌های فروخته‌شده', 'Pending Payments': 'پرداخت‌های در انتظار',
  'Requires manual verification': 'نیازمند تأیید دستی', 'Queue is clear': 'صف خالی است',
  'Daily Revenue (14 Days)': 'درآمد روزانه (۱۴ روز)', 'Approved manual bank transfers (USD)': 'واریزهای بانکی تأییدشده دستی (دلار)',
  'New Registrations (14 Days)': 'ثبت‌نام‌های جدید (۱۴ روز)', 'Telegram user signups': 'ثبت‌نام کاربران تلگرام',
  'No recorded data in this period': 'داده‌ای برای این بازه ثبت نشده است',
  'Review Pending Payments': 'بررسی پرداخت‌های در انتظار', 'Moderation Queue': 'صف بررسی نظارت',
  'Financial & Growth Reports': 'گزارش‌های مالی و رشد',
  'request(s) awaiting manual bank verification': 'درخواست منتظر تأیید بانکی دستی است',
  'Inspect user reports, blocks, and enforcement audit logs.': 'گزارش‌ها، مسدودیت‌ها و گزارش‌های اجرایی کاربران را بررسی کنید.',
  'DAU/MAU, coin consumption breakdown, and conversion rates.': 'DAU/MAU، مصرف سکه و نرخ تبدیل را بررسی کنید.',
  'Users': 'کاربران', 'Payments': 'پرداخت‌ها', 'Wallets & Ledger': 'کیف پول‌ها و دفتر کل',
  'Coins & Pricing': 'سکه‌ها و قیمت‌گذاری', 'VIP Subscriptions': 'اشتراک‌های ویژه', 'Virtual Gifts': 'هدیه‌های مجازی',
  'Referrals': 'دعوت دوستان', 'Moderation': 'مدیریت نظارت', 'Analytics': 'تحلیل‌ها',
  'Settings & RBAC': 'تنظیمات و سطح دسترسی', 'Admin Console': 'کنسول مدیریت', 'Sign Out': 'خروج',
  'Admin Navigation': 'ناوبری مدیریت', 'Language': 'زبان', 'Search': 'جستجو', 'Search...': 'جستجو...',
  'Loading users...': 'در حال بارگذاری کاربران...', 'Loading...': 'در حال بارگذاری...',
  'Search Telegram ID, username, name, referral code...': 'جستجوی شناسه تلگرام، نام کاربری، نام یا کد دعوت...',
  'All Account Statuses': 'همه وضعیت‌های حساب', 'Active': 'فعال', 'Pending Verification': 'منتظر تأیید',
  'Paused': 'مکث‌شده', 'Suspended': 'معلق', 'Banned': 'مسدود', 'Deleted': 'حذف‌شده',
  'All Verifications': 'همه وضعیت‌های تأیید', 'Verified': 'تأییدشده', 'Pending': 'در انتظار', 'Unverified': 'تأییدنشده', 'Rejected': 'ردشده',
  'No users match the current filter.': 'کاربری با این فیلتر یافت نشد.', 'User': 'کاربر', 'Telegram ID': 'شناسه تلگرام',
  'Account': 'حساب', '18+ Verification': 'تأیید بالای ۱۸ سال', 'VIP': 'ویژه', 'Joined': 'عضویت', 'Actions': 'عملیات',
  'Standard': 'عادی', 'Inspect user details': 'نمایش جزئیات کاربر', 'Approve 18+ verification': 'تأیید سن ۱۸ سال به بالا',
  'Restore user': 'بازگرداندن کاربر', 'Suspend user': 'تعلیق کاربر', 'No username': 'بدون نام کاربری',
  'Email Address': 'آدرس ایمیل', 'Password': 'رمز عبور', 'Sign In': 'ورود', 'Sign In to Admin Console': 'ورود به کنسول مدیریت',
  'Signing in...': 'در حال ورود...', 'Admin Sign In': 'ورود مدیر', 'Enter the 6-digit 2FA verification code from your authenticator app.': 'کد ۶ رقمی احراز هویت دومرحله‌ای را وارد کنید.',
  'Sign-in failed': 'ورود ناموفق بود', 'Network error': 'خطا در ارتباط شبکه', '2FA Authenticator Code': 'کد تأیید دو مرحله‌ای',
  'Nexora Platform': 'پلتفرم نکسورا', 'Role-based access to moderation, payments, wallets, and analytics.': 'دسترسی مبتنی بر نقش به نظارت، پرداخت‌ها، کیف پول‌ها و تحلیل‌ها.',
  'Analytics & Financial Reports': 'تحلیل‌ها و گزارش‌های مالی', 'User Management': 'مدیریت کاربران', 'Payment Management': 'مدیریت پرداخت‌ها',
  'Wallets & Financial Ledger': 'کیف پول‌ها و دفتر مالی', 'Coin Store & Feature Pricing': 'فروشگاه سکه و قیمت امکانات',
  'Virtual Gift Store': 'فروشگاه هدیه‌های مجازی', 'Referrals & Rewards': 'دعوت دوستان و پاداش‌ها',
  'Moderation & Safety': 'نظارت و ایمنی', 'Platform Settings & RBAC': 'تنظیمات پلتفرم و سطح دسترسی',
  'Save': 'ذخیره', 'Cancel': 'انصراف', 'Close': 'بستن', 'Delete': 'حذف', 'Create': 'ایجاد', 'Update': 'به‌روزرسانی',
  'Edit': 'ویرایش', 'Confirm': 'تأیید', 'Submit': 'ثبت', 'Refresh': 'به‌روزرسانی', 'Back': 'بازگشت', 'Previous': 'قبلی', 'Next': 'بعدی',
  'Status': 'وضعیت', 'Date': 'تاریخ', 'Amount': 'مبلغ', 'Type': 'نوع', 'Package': 'بسته', 'Price': 'قیمت',
  'Gift': 'هدیه', 'Reference': 'مرجع', 'Submitted': 'ارسال‌شده', 'Review': 'بررسی', 'Notes': 'یادداشت‌ها',
  'Active Status': 'وضعیت فعال', 'Deactivated': 'غیرفعال', 'Enabled': 'فعال', 'Disabled': 'غیرفعال',
  'Save Changes': 'ذخیره تغییرات', 'No data available': 'داده‌ای موجود نیست',
  'All Statuses': 'همه وضعیت‌ها', 'All Report Statuses': 'همه وضعیت‌های گزارش', 'All Member Statuses': 'همه وضعیت‌های اعضا',
  'Open': 'باز', 'Under Review': 'در حال بررسی', 'Resolved': 'حل‌شده', 'Dismissed': 'ردشده',
  'None': 'هیچ', 'Warning': 'هشدار', 'Suspend 7 Days': 'تعلیق ۷ روزه', 'Permanent Ban': 'مسدودیت دائمی',
  'Plan': 'طرح', 'Duration': 'مدت', 'Benefits': 'مزایا', 'Member Subscriptions': 'اشتراک‌های اعضا',
  'Add Plan': 'افزودن طرح', 'Plan name': 'نام طرح', 'Slug': 'نامک', 'Coins': 'سکه‌ها', 'Coin': 'سکه',
  'Gift name': 'نام هدیه', 'Description': 'توضیحات', 'Image Path': 'مسیر تصویر', 'Image': 'تصویر',
  'Search...': 'جستجو...', 'Filter': 'فیلتر', 'Filters': 'فیلترها', 'Sort': 'مرتب‌سازی', 'Export': 'خروجی',
  'Total': 'کل', 'Page': 'صفحه', 'of': 'از', 'Rows': 'ردیف', 'Per page': 'در هر صفحه',
  'Loading data': 'در حال بارگذاری داده‌ها', 'Loading data...': 'در حال بارگذاری داده‌ها...',
  'No matches found': 'هم‌تطابقی یافت نشد', 'No results': 'نتیجه‌ای یافت نشد', 'No results found': 'نتیجه‌ای یافت نشد',
  'Are you sure?': 'آیا مطمئن هستید؟', 'This action cannot be undone.': 'این عملیات قابل بازگشت نیست.',
  'Confirm Action': 'تأیید عملیات', 'Success': 'موفق', 'Warning': 'هشدار', 'Error': 'خطا', 'Failed': 'ناموفق',
  'Network error': 'خطا در شبکه', 'Unauthorized': 'دسترسی غیرمجاز', 'Forbidden': 'ممنوع', 'Not found': 'پیدا نشد',
  'Pending': 'در انتظار', 'Approved': 'تأییدشده', 'Rejected': 'ردشده', 'Cancelled': 'لغو‌شده', 'Expired': 'منقضی‌شده',
  'Reason / Context': 'دلیل / بافت', 'Reported User': 'کاربر گزارش‌شده', 'Reporter': 'گزارش‌دهنده',
  'Blocker TG': 'شناسه تلگرام مسدودکننده', 'Blocked TG': 'شناسه تلگرام مسدودشده', 'Timestamp': 'زمان ثبت', 'Actor': 'عامل',
  'Bank Account & Payment Instructions': 'اطلاعات حساب بانکی و راهنمای پرداخت', 'Admin Team & RBAC': 'تیم مدیران و سطح دسترسی',
  'Full name': 'نام کامل', 'Password (8+ chars)': 'رمز عبور (حداقل ۸ کاراکتر)', 'Super Admin': 'مدیر ارشد', 'Moderator': 'ناظر',
  'Finance Manager': 'مدیر مالی', 'Support Agent': 'پشتیبان', 'Two-factor Authentication': 'احراز هویت دومرحله‌ای',
  'Secret Key': 'کلید محرمانه', 'Enable': 'فعال‌سازی', 'Disable': 'غیرفعال‌سازی',
  'Reward & Anti-Abuse Limits': 'محدودیت پاداش و جلوگیری از سوءاستفاده', '24h High-Velocity Flags': 'پرچم‌های سرعت بالا در ۲۴ ساعت',
  'Referrers with 5+ signups in 24h': 'دعوت‌کنندگان با ۵ ثبت‌نام یا بیشتر در ۲۴ ساعت',
  'TG ID': 'شناسه تلگرام', 'Invited / Rewarded': 'دعوت‌شده / پاداش‌داده‌شده',
  'Coin Balance': 'موجودی سکه', 'Fiat Balance': 'موجودی ارز', 'Purchased / Spent': 'خریداری‌شده / مصرف‌شده',
  'Recent Coin Transactions': 'تراکنش‌های اخیر سکه', 'Feature Coin Costs': 'هزینه سکه امکانات',
  'Coin Consumption Breakdown': 'جزئیات مصرف سکه', 'VIP Subscription Distribution': 'پخش اشتراک‌های ویژه',
  'Matchmaking & Random Chat': 'هم‌تطابق و گفتگوی تصادفی', 'Total Matched Pairs': 'کل زوج‌های هم‌تطابق‌یافته', 'Random Chat Sessions': 'جلسات گفتگوی تصادفی',
  'Daily new Telegram accounts': 'حساب‌های جدید تلگرام در هر روز', 'No coin consumption recorded in this period.': 'مصرف سکه‌ای در این بازه ثبت نشده است.',
  'Today': 'امروز', 'Yesterday': 'دیروز', 'This Week': 'این هفته', 'This Month': 'این ماه',
};

export function translateText(language, text) {
  if (normalizeLanguage(language) !== 'fa') return text;
  let value = String(text || '');
  const trimmed = value.trim();
  if (faText[trimmed]) {
    const leading = value.match(/^\s*/)?.[0] || '';
    const trailing = value.match(/\s*$/)?.[0] || '';
    value = `${leading}${faText[trimmed]}${trailing}`;
  }

  const partials = {
    'User suspended for 7 days': 'کاربر برای ۷ روز تعلیق شد',
    'User account restored': 'حساب کاربر بازگردانده شد',
    'User adult verification approved': 'تأیید ۱۸ سالگی کاربر تأیید شد',
    'Payment approved and wallet credited once': 'پرداخت تأیید و کیف پول یک بار شارژ شد',
    'Payment rejected': 'پرداخت رد شد', 'Report reviewed and moderation action logged': 'گزارش بررسی و اقدام نظارتی ثبت شد',
    'Coin package updated': 'بسته سکه به‌روزرسانی شد', 'Coin package created': 'بسته سکه ایجاد شد', 'Package deactivated': 'بسته غیرفعال شد', 'Package activated': 'بسته فعال شد',
    'Updated pricing for': 'قیمت‌گذاری به‌روزرسانی شد برای', 'Gift image uploaded': 'تصویر هدیه بارگذاری شد', 'Gift updated': 'هدیه به‌روزرسانی شد', 'Gift created': 'هدیه ایجاد شد',
    'Gift deactivated': 'هدیه غیرفعال شد', 'Gift activated': 'هدیه فعال شد', 'Referral & daily reward configuration saved': 'تنظیمات دعوت و پاداش روزانه ذخیره شد',
    'Two-factor authentication enabled': 'احراز هویت دومرحله‌ای فعال شد', 'Two-factor authentication disabled': 'احراز هویت دومرحله‌ای غیرفعال شد',
    'Admin account created': 'حساب مدیر ایجاد شد', 'Saved setting': 'تنظیمات ذخیره شد',
    'Wallet adjusted with immutable ledger entry': 'کیف پول با ثبت دائمی دفتر کل تنظیم شد',
    'VIP plan updated': 'طرح ویژه به‌روزرسانی شد', 'VIP plan created': 'طرح ویژه ایجاد شد', 'Subscription marked': 'اشتراک تغییر وضعیت داد',
    'Loading': 'در حال بارگذاری', 'No': 'بدون', 'No ': 'بدون ', 'All ': 'همه ', 'Search ': 'جستجو ',
    'Coin': 'سکه', 'Coins': 'سکه‌ها', 'Coins (+Bonus)': 'سکه‌ها (جایزه)', 'Fiat': 'ارز', 'Balance': 'موجودی',
    'Plan': 'طرح', 'Duration': 'مدت', 'Benefits': 'مزایا', 'Active': 'فعال', 'Expired': 'منقضی', 'Cancelled': 'لغو‌شده',
    'Open': 'باز', 'Under Review': 'در حال بررسی', 'Resolved': 'حل‌شده', 'Dismissed': 'ردشده',
    'Open': 'باز', 'Warning': 'هشدار', 'Permanent Ban': 'مسدودیت دائمی', 'Suspend 7 Days': 'تعلیق ۷ روزه',
    'none': 'هیچ', 'Role': 'نقش', 'Name': 'نام', 'Email': 'ایمیل', 'Reason': 'دلیل', 'Context': 'بافت',
    'Blocked': 'مسدود', 'Blocker': 'مسدودکننده', 'Reporter': 'گزارش‌دهنده', 'Reported': 'گزارش‌شده',
    'Date': 'تاریخ', 'Date & Time': 'تاریخ و زمان', 'Time': 'زمان', 'Status': 'وضعیت', 'Profile': 'پروفایل', 'Wallet': 'کیف پول',
    'Coins': 'سکه‌ها', 'Revenue': 'درآمد', 'Registrations': 'ثبت‌نام‌ها', 'Revenue (': 'درآمد (', 'User Registrations (': 'ثبت‌نام کاربران ('
  };

  const entries = Object.entries(partials).sort((a, b) => b[0].length - a[0].length);
  for (const [english, persian] of entries) {
    value = value.replaceAll(english, persian);
  }
  return value;
}
