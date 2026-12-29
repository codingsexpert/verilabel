from pydantic_settings import BaseSettings, SettingsConfigDict

# Allows localhost, private LAN IPs (e.g. iPad testing), mDNS .local hosts, and Vercel preview/prod domains.
ALLOWED_ORIGIN_REGEX = (
    r"^(https?://(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|"
    r"192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[^/]+\.local)(:\d+)?|"
    r"https://[a-z0-9-]+\.vercel\.app)$"
)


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
    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-20b"
    label_price_cents: int = 50
    annotator_payout_cents: int = 30
    qa_pass_threshold: float = 0.80
    frontend_url: str = "http://localhost:3000"
    environment: str = "development"
    auth_required: bool = False
    auth_jwt_secret: str = "verilabel-dev-secret-change-in-prod"
    outbound_webhook_secret: str = ""
    supabase_url: str = "https://pyvatdleyxmkxqxidesf.supabase.co"
    supabase_publishable_key: str = ""
    supabase_secret_key: str = ""

    @property
    def supabase_api_key(self) -> str:
        """Return whichever Supabase API key is configured for /auth/v1/user checks."""
        return (self.supabase_publishable_key or self.supabase_secret_key).strip()

    @property
    def is_production(self) -> bool:
        """Return True when running in production mode."""
        return self.environment.strip().lower() == "production"

    @property
    def is_auth_enforced(self) -> bool:
        """Require Bearer auth on protected endpoints in production or when explicitly enabled."""
        return self.is_production or self.auth_required

    @property
    def has_strong_secrets(self) -> bool:
        """Return True when JWT and outbound webhook secrets are non-default and distinct."""
        jwt_s = self.auth_jwt_secret.strip()
        wh_s = self.outbound_webhook_secret.strip()
        return (
            bool(jwt_s)
            and "dev-secret" not in jwt_s
            and "replace_with" not in jwt_s
            and bool(wh_s)
            and "replace_with" not in wh_s
            and jwt_s != wh_s
        )

    @property
    def is_gemini_configured(self) -> bool:
        """Return True when a Gemini API key is configured."""
        key = self.gemini_api_key.strip()
        return bool(key) and "replace_me" not in key

    @property
    def is_groq_configured(self) -> bool:
        """Return True when a Groq API key is configured."""
        key = self.groq_api_key.strip()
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
