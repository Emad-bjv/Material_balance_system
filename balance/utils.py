def normalize_persian_text(text: str) -> str:
    """
    نرمال‌سازی متون فارسی برای جلوگیری از ثبت رکوردهای تکراری
    به‌خصوص در مورد ی و ک عربی و فاصله‌های اضافی
    """
    if not text:
        return ""
        
    replacements = {
        "ي": "ی",
        "ك": "ک",
        "ة": "ه",
        "‌": " ",  # تبدیل نیم‌فاصله به فاصله برای یکپارچگی بیشتر در جستجو
    }
    
    normalized = text.strip()
    for key, value in replacements.items():
        normalized = normalized.replace(key, value)
        
    # حذف فاصله‌های اضافی بین کلمات
    return " ".join(normalized.split())


def parse_date_query_param(date_str):
    """
    Parses a date string (either Jalali '1402-05-01' or Gregorian '2023-07-23')
    into a standard Python datetime.date object.
    """
    if not date_str or not isinstance(date_str, str):
        return None
    date_str = date_str.strip()
    import re
    if not re.match(r'^\d{4}[-/]\d{1,2}[-/]\d{1,2}$', date_str):
        return None
    parts = [int(p) for p in re.split(r'[-/]', date_str)]
    if len(parts) != 3:
        return None
    if parts[0] > 1700:
        import datetime
        try:
            return datetime.date(parts[0], parts[1], parts[2])
        except ValueError:
            return None
    else:
        import jdatetime
        try:
            return jdatetime.date(parts[0], parts[1], parts[2]).togregorian()
        except ValueError:
            return None
