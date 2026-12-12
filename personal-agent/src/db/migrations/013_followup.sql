-- Təklifdən sonra müştəriyə son yazılan gün (soyuyan təklifləri tutmaq üçün)
ALTER TABLE proposals ADD COLUMN followed_at TEXT;
