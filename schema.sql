-- Referência do esquema usado pelo backend.
-- NÃO é obrigatório executar: o server.js cria o que faltar automaticamente ao iniciar.

CREATE DATABASE IF NOT EXISTS reuse CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE reuse;

CREATE TABLE IF NOT EXISTS usuarios (
    id_usuario INT AUTO_INCREMENT PRIMARY KEY,
    nome_usuario VARCHAR(100) NOT NULL,
    email_usuario VARCHAR(150) NOT NULL UNIQUE,
    telefone VARCHAR(20) NULL,
    senha_usuario VARCHAR(255) NOT NULL,      -- hash bcrypt
    cidade VARCHAR(100) NULL,
    foto_perfil VARCHAR(255) NULL,
    data_cadastro TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS anuncios (
    id_anuncio INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,
    titulo VARCHAR(100) NOT NULL,
    categoria VARCHAR(30) NOT NULL,
    tipo VARCHAR(20) NOT NULL DEFAULT 'DOACAO',   -- DOACAO | NECESSIDADE
    descricao TEXT NOT NULL,
    conservacao VARCHAR(20) NULL,                 -- NOVO | SEMINOVO | USADO
    imagem VARCHAR(255) NULL,
    data_criacao TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_anuncios_usuario (id_usuario),
    CONSTRAINT fk_anuncios_usuario FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario) ON DELETE CASCADE
) CHARACTER SET utf8mb4;
