CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL UNIQUE,
    status VARCHAR(50) NOT NULL DEFAULT 'active',
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS system_roles (
    id VARCHAR(100) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    source_skill VARCHAR(255) NOT NULL UNIQUE,
    md_content TEXT NOT NULL,
    parsed_profile JSONB,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    source_type VARCHAR(50) NOT NULL DEFAULT 'custom',
    source_role_id VARCHAR(100) REFERENCES system_roles(id),
    is_favorite BOOLEAN NOT NULL DEFAULT FALSE,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    current_version_id UUID,
    status VARCHAR(50) NOT NULL DEFAULT 'active',
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS role_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    md_content TEXT NOT NULL,
    parsed_profile JSONB,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    UNIQUE(role_id, version)
);

CREATE TABLE IF NOT EXISTS conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    scene VARCHAR(50) NOT NULL,
    role_version_id UUID NOT NULL REFERENCES role_versions(id),
    title VARCHAR(255),
    status VARCHAR(50) NOT NULL DEFAULT 'draft',
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS conversation_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_type VARCHAR(50) NOT NULL,
    content_text TEXT,
    audio_url TEXT,
    tokens INTEGER,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attachments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
    scene VARCHAR(50) NOT NULL,
    label VARCHAR(100) NOT NULL,
    input_type VARCHAR(50) NOT NULL DEFAULT 'file',
    file_name VARCHAR(255),
    file_type VARCHAR(50),
    file_size INTEGER,
    storage_key TEXT,
    parse_status VARCHAR(50) NOT NULL DEFAULT 'pending',
    extracted_text TEXT,
    summary_text TEXT,
    error_message TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS model_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    stt_model VARCHAR(255) NOT NULL,
    tts_model VARCHAR(255) NOT NULL,
    report_model VARCHAR(255) NOT NULL,
    llm_model VARCHAR(255) NOT NULL,
    voice_preset_id VARCHAR(255),
    prompt_templates JSONB,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS model_runtime_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    runtime_key VARCHAR(50) NOT NULL,
    connection_mode VARCHAR(50) NOT NULL DEFAULT 'builtin',
    provider VARCHAR(255) NOT NULL,
    model VARCHAR(255) NOT NULL,
    endpoint TEXT NOT NULL,
    api_key_ref VARCHAR(255),
    gateway_path TEXT,
    health_check_url TEXT,
    request_headers JSONB,
    timeout_ms INTEGER NOT NULL DEFAULT 60000,
    params JSONB,
    last_check_status VARCHAR(50) DEFAULT '未检查',
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
    UNIQUE(user_id, runtime_key)
);

CREATE TABLE IF NOT EXISTS hotwords (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category VARCHAR(50) NOT NULL,
    word VARCHAR(255) NOT NULL,
    replacement VARCHAR(255),
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    report_type VARCHAR(100) NOT NULL,
    verdict TEXT,
    summary_text TEXT NOT NULL,
    sections JSONB,
    report_html TEXT,
    action_items JSONB,
    risks JSONB,
    next_steps JSONB,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS exports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    export_type VARCHAR(50) NOT NULL DEFAULT 'html',
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    storage_key TEXT,
    error_message TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
