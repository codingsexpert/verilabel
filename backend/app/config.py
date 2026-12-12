from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = ""
    stripe_secret_key: str = ""
    stripe_webhook_secret: str = ""
    stripe_metered_price_id: str = ""
    stripe_meter_id: str = ""
    stripe_meter_event_name: str = "verified_labels_submitted"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-flash-lite-latest"
    label_price_cents: int = 50
    qa_pass_threshold: float = 0.80
    frontend_url: str = "http://localhost:3000"

    @property
    def is_gemini_configured(self) -> bool:
        """Return True when a Gemini API key is configured."""
        key = self.gemini_api_key.strip()
        return bool(key) and "replace_me" not in key

    @property
    def is_stripe_configured(self) -> bool:
        """Return True when a real Stripe secret key appears configured."""
        key = self.stripe_secret_key.strip()
        return bool(key) and "replace_me" not in key and (
            key.startswith("sk_test_") or key.startswith("rk_test_")
        )

    @property
    def is_database_configured(self) -> bool:
        """Return True when a real Supabase/Postgres URL appears configured."""
        url = self.database_url.strip()
        return bool(url) and "<password>" not in url and "<project-ref>" not in url


settings = Settings()
