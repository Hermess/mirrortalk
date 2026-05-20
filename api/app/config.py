from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "觅谈 MirrorTalk API"
    env: str = "development"
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]
    database_url: str = "postgresql://postgres:postgres@localhost:5432/ai_dialog"
    redis_url: str = "redis://localhost:6379/0"
    model_gateway_base_url: str = "https://dashscope.aliyuncs.com/compatible-mode/v1"
    model_gateway_api_key: str = ""
    model_gateway_default_model: str = "deepseek-v4-flash"
    model_gateway_dialogue_model: str = "deepseek-v4-flash"
    model_gateway_report_model: str = "qwen3.6-plus"
    volcengine_sauc_ws_url: str = "wss://openspeech.bytedance.com/api/v3/sauc/bigmodel"
    volcengine_sauc_app_id: str = ""
    volcengine_sauc_access_key: str = ""
    volcengine_sauc_resource_id: str = "volc.bigasr.sauc.duration"
    volcengine_tts_url: str = "https://openspeech.bytedance.com/api/v1/tts"
    volcengine_tts_app_id: str = ""
    volcengine_tts_access_token: str = ""
    volcengine_tts_secret_key: str = ""
    volcengine_tts_cluster: str = "volcano_tts"
    volcengine_tts_default_voice: str = "zh_female_vv_uranus_bigtts"

    model_config = SettingsConfigDict(env_file=(".env", ".env.local"), env_file_encoding="utf-8")


@lru_cache
def get_settings() -> Settings:
    return Settings()
