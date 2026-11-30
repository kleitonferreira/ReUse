const express = require("express");
const mysql = require("mysql2/promise");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const app = express();

app.use(cors());

// Evita que o navegador guarde versões antigas das páginas, scripts e respostas da API
app.use((req, res, next) => {
    if (!req.path.startsWith("/uploads")) {
        res.set("Cache-Control", "no-store");
    }
    next();
});
// Limite maior porque as imagens chegam em base64 dentro do JSON
app.use(express.json({ limit: "8mb" }));

// ======================================
// CONFIGURAÇÕES
// ======================================

const PORTA = process.env.PORT || 3000;

const CONFIG_BANCO = {
    host: process.env.DB_HOST || "localhost",
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "095960",
    database: process.env.DB_NAME || "reuse",
    port: Number(process.env.DB_PORT) || 3306
};

const PASTA_FRONT = path.join(__dirname, "..");
const PASTA_UPLOADS = path.join(__dirname, "uploads");

const CATEGORIAS = ["Moveis", "Eletronicos", "Roupas", "Livros", "Brinquedos", "Outros"];
const TIPOS = ["DOACAO", "NECESSIDADE"];
const CONSERVACOES = ["NOVO", "SEMINOVO", "USADO"];

const TAMANHO_MAXIMO_IMAGEM = 5 * 1024 * 1024; // 5 MB
const VALIDADE_TOKEN_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias

if (!fs.existsSync(PASTA_UPLOADS)) {
    fs.mkdirSync(PASTA_UPLOADS, { recursive: true });
}

// ======================================
// CONEXÃO COM O BANCO DE DADOS
// ======================================

const banco = mysql.createPool({
    ...CONFIG_BANCO,
    waitForConnections: true,
    connectionLimit: 10
});

// ======================================
// CRIAÇÃO AUTOMÁTICA DAS TABELAS
// ======================================
// Cria o que estiver faltando, sem apagar nem alterar dados existentes.

async function prepararBanco() {

    // Garante que o banco de dados exista
    const { database, ...semBanco } = CONFIG_BANCO;
    const conexao = await mysql.createConnection(semBanco);
    await conexao.query(
        `CREATE DATABASE IF NOT EXISTS \`${database}\`
         CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await conexao.end();

    // Tabela de usuários
    await banco.query(`
        CREATE TABLE IF NOT EXISTS usuarios (
            id_usuario INT AUTO_INCREMENT PRIMARY KEY,
            nome_usuario VARCHAR(100) NOT NULL,
            email_usuario VARCHAR(150) NOT NULL UNIQUE,
            telefone VARCHAR(20) NULL,
            senha_usuario VARCHAR(255) NOT NULL,
            cidade VARCHAR(100) NULL,
            foto_perfil VARCHAR(255) NULL,
            data_cadastro TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) CHARACTER SET utf8mb4
    `);

    // Se a tabela já existia, adiciona as colunas novas que faltarem
    const [colunas] = await banco.query(
        `SELECT COLUMN_NAME, COLUMN_TYPE
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'usuarios'`,
        [CONFIG_BANCO.database]
    );

    const nomesColunas = colunas.map(c => c.COLUMN_NAME.toLowerCase());

    if (!nomesColunas.includes("cidade")) {
        await banco.query("ALTER TABLE usuarios ADD COLUMN cidade VARCHAR(100) NULL");
    }

    if (!nomesColunas.includes("foto_perfil")) {
        await banco.query("ALTER TABLE usuarios ADD COLUMN foto_perfil VARCHAR(255) NULL");
    }

    // Tabela de anúncios (a chave estrangeira usa o mesmo tipo do id_usuario existente)
    const colunaId = colunas.find(c => c.COLUMN_NAME.toLowerCase() === "id_usuario");
    const tipoId = colunaId ? colunaId.COLUMN_TYPE : "INT";

    const definicaoAnuncios = (comChave) => `
        CREATE TABLE IF NOT EXISTS anuncios (
            id_anuncio INT AUTO_INCREMENT PRIMARY KEY,
            id_usuario ${tipoId} NOT NULL,
            titulo VARCHAR(100) NOT NULL,
            categoria VARCHAR(30) NOT NULL,
            tipo VARCHAR(20) NOT NULL DEFAULT 'DOACAO',
            descricao TEXT NOT NULL,
            conservacao VARCHAR(20) NULL,
            imagem VARCHAR(255) NULL,
            data_criacao TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_anuncios_usuario (id_usuario)
            ${comChave
                ? ", CONSTRAINT fk_anuncios_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario) ON DELETE CASCADE"
                : ""}
        ) CHARACTER SET utf8mb4
    `;

    try {
        await banco.query(definicaoAnuncios(true));
    } catch (erro) {
        console.warn("Não foi possível criar a chave estrangeira, criando sem ela:", erro.message);
        await banco.query(definicaoAnuncios(false));
    }

    console.log("Banco de dados pronto.");
}

// ======================================
// AUTENTICAÇÃO (token assinado com HMAC)
// ======================================

function obterSegredo() {

    if (process.env.JWT_SECRET) {
        return process.env.JWT_SECRET;
    }

    // Sem variável de ambiente: gera um segredo aleatório e guarda em arquivo
    const arquivo = path.join(__dirname, ".jwt_secret");

    if (!fs.existsSync(arquivo)) {
        fs.writeFileSync(arquivo, crypto.randomBytes(48).toString("hex"), { mode: 0o600 });
    }

    return fs.readFileSync(arquivo, "utf8").trim();
}

const SEGREDO = obterSegredo();

function assinar(texto) {
    return crypto.createHmac("sha256", SEGREDO).update(texto).digest("base64url");
}

function criarToken(id_usuario) {
    const corpo = Buffer.from(JSON.stringify({
        id: id_usuario,
        exp: Date.now() + VALIDADE_TOKEN_MS
    })).toString("base64url");

    return corpo + "." + assinar(corpo);
}

function lerToken(token) {

    if (typeof token !== "string" || !token.includes(".")) {
        return null;
    }

    const [corpo, assinatura] = token.split(".");
    const esperada = assinar(corpo);

    const a = Buffer.from(assinatura);
    const b = Buffer.from(esperada);

    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return null;
    }

    try {
        const dados = JSON.parse(Buffer.from(corpo, "base64url").toString("utf8"));
        return dados.exp > Date.now() ? dados : null;
    } catch {
        return null;
    }
}

// Middleware: exige usuário logado (cabeçalho Authorization: Bearer <token>)
function autenticar(req, res, next) {

    const cabecalho = req.headers.authorization || "";
    const token = cabecalho.startsWith("Bearer ") ? cabecalho.slice(7) : "";
    const dados = lerToken(token);

    if (!dados) {
        return res.status(401).json({
            mensagem: "Sessão expirada. Faça login novamente."
        });
    }

    req.id_usuario = dados.id;
    next();
}

// ======================================
// FUNÇÕES AUXILIARES
// ======================================

class ErroHttp extends Error {
    constructor(status, mensagem) {
        super(mensagem);
        this.status = status;
    }
}

function textoLimpo(valor) {
    return typeof valor === "string" ? valor.trim() : "";
}

function emailValido(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 150;
}

// Salva uma imagem enviada em base64 (data URL) na pasta uploads
// e devolve o caminho relativo (ex.: /uploads/abc.jpg)
function salvarImagem(dataUrl) {

    if (typeof dataUrl !== "string") {
        throw new ErroHttp(400, "Imagem inválida.");
    }

    const cabecalho = /^data:image\/(png|jpeg|webp);base64,/.exec(dataUrl.slice(0, 40));

    if (!cabecalho) {
        throw new ErroHttp(400, "Formato de imagem não suportado. Use PNG, JPG ou WEBP.");
    }

    const buffer = Buffer.from(dataUrl.slice(cabecalho[0].length), "base64");

    if (buffer.length === 0 || buffer.length > TAMANHO_MAXIMO_IMAGEM) {
        throw new ErroHttp(400, "A imagem deve ter no máximo 5 MB.");
    }

    // Confere o conteúdo real do arquivo (não só o que o cliente declarou)
    const ehPng = buffer.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const ehJpeg = buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    const ehWebp = buffer.subarray(0, 4).toString("latin1") === "RIFF"
                && buffer.subarray(8, 12).toString("latin1") === "WEBP";

    const extensao = ehPng ? "png" : ehJpeg ? "jpg" : ehWebp ? "webp" : null;

    if (!extensao) {
        throw new ErroHttp(400, "O arquivo enviado não é uma imagem válida.");
    }

    const nomeArquivo = crypto.randomUUID() + "." + extensao;
    fs.writeFileSync(path.join(PASTA_UPLOADS, nomeArquivo), buffer);

    return "/uploads/" + nomeArquivo;
}

function removerImagem(caminho) {

    if (typeof caminho !== "string" || !caminho.startsWith("/uploads/")) {
        return;
    }

    fs.unlink(path.join(PASTA_UPLOADS, path.basename(caminho)), () => {});
}

// Transforma o caminho salvo no banco em URL completa
function urlImagem(req, caminho) {
    return caminho ? `${req.protocol}://${req.get("host")}${caminho}` : "";
}

function formatarAnuncio(req, linha) {
    return {
        id_anuncio: linha.id_anuncio,
        id_usuario: linha.id_usuario,
        titulo: linha.titulo,
        categoria: linha.categoria,
        tipo: linha.tipo,
        descricao: linha.descricao,
        conservacao: linha.conservacao || "",
        imagem: urlImagem(req, linha.imagem),
        data_criacao: linha.data_criacao,
        nome_usuario: linha.nome_usuario,
        cidade: linha.cidade || ""
    };
}

function formatarUsuario(req, linha) {
    return {
        id_usuario: linha.id_usuario,
        nome_usuario: linha.nome_usuario,
        email_usuario: linha.email_usuario,
        telefone: linha.telefone || "",
        cidade: linha.cidade || "",
        foto_perfil: urlImagem(req, linha.foto_perfil)
    };
}

// Limite simples de tentativas de login (por IP + e-mail)
const tentativasLogin = new Map();
const MAX_TENTATIVAS = 10;
const JANELA_TENTATIVAS_MS = 15 * 60 * 1000;

function loginBloqueado(chave) {
    const registro = tentativasLogin.get(chave);
    if (!registro) return false;
    if (Date.now() - registro.inicio > JANELA_TENTATIVAS_MS) {
        tentativasLogin.delete(chave);
        return false;
    }
    return registro.total >= MAX_TENTATIVAS;
}

function registrarFalhaLogin(chave) {
    const registro = tentativasLogin.get(chave);
    if (!registro || Date.now() - registro.inicio > JANELA_TENTATIVAS_MS) {
        tentativasLogin.set(chave, { inicio: Date.now(), total: 1 });
    } else {
        registro.total++;
    }
}

// ======================================
// ROTA INICIAL
// ======================================

app.get("/", (req, res) => {
    res.send("Backend do ReUse funcionando!");
});

// ======================================
// ROTA DE CADASTRO DE USUÁRIOS
// ======================================

app.post("/usuarios", async (req, res) => {

    try {

        console.log("Recebi uma tentativa de cadastro!");

        // Recebe os dados enviados pelo formulário
        const corpo = req.body || {};
        const nome_usuario = textoLimpo(corpo.nome_usuario);
        const email_usuario = textoLimpo(corpo.email_usuario);
        const telefone_usuario = textoLimpo(corpo.telefone_usuario);
        const senha_usuario = corpo.senha_usuario;

        console.log("Nome:", nome_usuario);
        console.log("Email:", email_usuario);
        console.log("Senha:", senha_usuario ? "Recebida" : "Vazia");

        // Verifica os campos obrigatórios
        if (!nome_usuario || !email_usuario || !senha_usuario) {

            return res.status(400).json({
                mensagem: "Preencha os campos obrigatórios."
            });

        }

        if (!emailValido(email_usuario)) {
            return res.status(400).json({ mensagem: "E-mail inválido." });
        }

        if (typeof senha_usuario !== "string" || senha_usuario.length < 6) {
            return res.status(400).json({
                mensagem: "A senha deve ter pelo menos 6 caracteres."
            });
        }

        if (nome_usuario.length > 100 || telefone_usuario.length > 20) {
            return res.status(400).json({
                mensagem: "Nome ou telefone muito longo."
            });
        }

        // Verifica se o e-mail já existe
        const [usuarios] = await banco.execute(
            "SELECT id_usuario FROM usuarios WHERE email_usuario = ?",
            [email_usuario]
        );

        if (usuarios.length > 0) {

            return res.status(409).json({
                mensagem: "Este e-mail já está cadastrado."
            });

        }

        // Criptografa a senha
        const senhaHash = await bcrypt.hash(senha_usuario, 10);

        // Insere os dados no banco
        const [resultado] = await banco.execute(
            `INSERT INTO usuarios
            (nome_usuario, email_usuario, telefone, senha_usuario)
            VALUES (?, ?, ?, ?)`,
            [
                nome_usuario,
                email_usuario,
                telefone_usuario || null,
                senhaHash
            ]
        );

        res.status(201).json({
            mensagem: "Usuário cadastrado com sucesso!",
            id_usuario: resultado.insertId
        });

    } catch (erro) {

        console.error("Erro ao cadastrar:", erro);

        res.status(500).json({
            mensagem: "Erro ao cadastrar usuário."
        });

    }

});

// ======================================
// ROTA DE LOGIN
// ======================================

// Hash fictício para gastar o mesmo tempo quando o e-mail não existe
const HASH_FALSO = bcrypt.hashSync("senha-inexistente", 10);

app.post("/login", async (req, res) => {

    try {

        const corpo = req.body || {};
        const email_usuario = textoLimpo(corpo.email_usuario);
        const senha_usuario = corpo.senha_usuario;

        if (!email_usuario || typeof senha_usuario !== "string" || !senha_usuario) {
            return res.status(400).json({
                mensagem: "Informe e-mail e senha."
            });
        }

        const chave = req.ip + "|" + email_usuario.toLowerCase();

        if (loginBloqueado(chave)) {
            return res.status(429).json({
                mensagem: "Muitas tentativas. Tente novamente em alguns minutos."
            });
        }

        const [usuarios] = await banco.execute(
            `SELECT id_usuario, nome_usuario, email_usuario, telefone,
                    senha_usuario, cidade, foto_perfil
             FROM usuarios WHERE email_usuario = ?`,
            [email_usuario]
        );

        const usuario = usuarios[0];

        const senhaCorreta = await bcrypt.compare(
            senha_usuario,
            usuario ? usuario.senha_usuario : HASH_FALSO
        );

        if (!usuario || !senhaCorreta) {
            registrarFalhaLogin(chave);
            return res.status(401).json({
                mensagem: "E-mail ou senha incorretos."
            });
        }

        tentativasLogin.delete(chave);

        res.json({
            mensagem: "Login realizado com sucesso!",
            token: criarToken(usuario.id_usuario),
            usuario: formatarUsuario(req, usuario)
        });

    } catch (erro) {

        console.error("Erro no login:", erro);

        res.status(500).json({
            mensagem: "Erro ao realizar login."
        });

    }

});

// ======================================
// ROTAS DO PERFIL (usuário logado)
// ======================================

async function buscarUsuario(id_usuario) {

    const [linhas] = await banco.execute(
        `SELECT id_usuario, nome_usuario, email_usuario, telefone, cidade, foto_perfil
         FROM usuarios WHERE id_usuario = ?`,
        [id_usuario]
    );

    return linhas[0] || null;
}

app.get("/perfil", autenticar, async (req, res) => {

    try {

        const usuario = await buscarUsuario(req.id_usuario);

        if (!usuario) {
            return res.status(401).json({
                mensagem: "Sessão expirada. Faça login novamente."
            });
        }

        res.json(formatarUsuario(req, usuario));

    } catch (erro) {

        console.error("Erro ao buscar perfil:", erro);
        res.status(500).json({ mensagem: "Erro ao buscar perfil." });

    }

});

app.put("/perfil", autenticar, async (req, res) => {

    try {

        const corpo = req.body || {};
        const nome_usuario = textoLimpo(corpo.nome_usuario);
        const email_usuario = textoLimpo(corpo.email_usuario);
        const telefone = textoLimpo(corpo.telefone);
        const cidade = textoLimpo(corpo.cidade);

        if (!nome_usuario || !email_usuario) {
            return res.status(400).json({
                mensagem: "Nome e e-mail são obrigatórios."
            });
        }

        if (!emailValido(email_usuario)) {
            return res.status(400).json({ mensagem: "E-mail inválido." });
        }

        if (nome_usuario.length > 100 || telefone.length > 20 || cidade.length > 100) {
            return res.status(400).json({
                mensagem: "Algum campo excede o tamanho permitido."
            });
        }

        // O e-mail não pode pertencer a outro usuário
        const [existente] = await banco.execute(
            "SELECT id_usuario FROM usuarios WHERE email_usuario = ? AND id_usuario <> ?",
            [email_usuario, req.id_usuario]
        );

        if (existente.length > 0) {
            return res.status(409).json({
                mensagem: "Este e-mail já está em uso por outra conta."
            });
        }

        await banco.execute(
            `UPDATE usuarios
             SET nome_usuario = ?, email_usuario = ?, telefone = ?, cidade = ?
             WHERE id_usuario = ?`,
            [nome_usuario, email_usuario, telefone || null, cidade || null, req.id_usuario]
        );

        const usuario = await buscarUsuario(req.id_usuario);

        res.json({
            mensagem: "Perfil atualizado com sucesso!",
            usuario: formatarUsuario(req, usuario)
        });

    } catch (erro) {

        console.error("Erro ao atualizar perfil:", erro);
        res.status(500).json({ mensagem: "Erro ao atualizar perfil." });

    }

});

app.put("/perfil/foto", autenticar, async (req, res) => {

    try {

        const caminho = salvarImagem((req.body || {}).imagem);

        const [linhas] = await banco.execute(
            "SELECT foto_perfil FROM usuarios WHERE id_usuario = ?",
            [req.id_usuario]
        );

        if (linhas.length === 0) {
            removerImagem(caminho);
            return res.status(401).json({
                mensagem: "Sessão expirada. Faça login novamente."
            });
        }

        const fotoAntiga = linhas[0].foto_perfil;

        await banco.execute(
            "UPDATE usuarios SET foto_perfil = ? WHERE id_usuario = ?",
            [caminho, req.id_usuario]
        );

        // Apaga a foto anterior para não acumular arquivos
        removerImagem(fotoAntiga);

        res.json({
            mensagem: "Foto atualizada com sucesso!",
            foto_perfil: urlImagem(req, caminho)
        });

    } catch (erro) {

        if (erro instanceof ErroHttp) {
            return res.status(erro.status).json({ mensagem: erro.message });
        }

        console.error("Erro ao atualizar foto:", erro);
        res.status(500).json({ mensagem: "Erro ao atualizar foto." });

    }

});

// ======================================
// ROTAS DE ANÚNCIOS
// ======================================

const SELECT_ANUNCIOS = `
    SELECT a.id_anuncio, a.id_usuario, a.titulo, a.categoria, a.tipo,
           a.descricao, a.conservacao, a.imagem, a.data_criacao,
           u.nome_usuario, u.cidade
    FROM anuncios a
    JOIN usuarios u ON u.id_usuario = a.id_usuario
`;

// Lista pública. Filtros opcionais: ?busca=&tipo=&categoria=
app.get("/anuncios", async (req, res) => {

    try {

        const condicoes = [];
        const parametros = [];

        const busca = textoLimpo(req.query.busca);
        const tipo = textoLimpo(req.query.tipo);
        const categoria = textoLimpo(req.query.categoria);

        if (busca) {
            condicoes.push("a.titulo LIKE ?");
            parametros.push("%" + busca.replace(/[\\%_]/g, "\\$&") + "%");
        }

        if (tipo) {
            condicoes.push("a.tipo = ?");
            parametros.push(tipo);
        }

        if (categoria) {
            condicoes.push("a.categoria = ?");
            parametros.push(categoria);
        }

        const where = condicoes.length ? " WHERE " + condicoes.join(" AND ") : "";

        const [linhas] = await banco.execute(
            SELECT_ANUNCIOS + where + " ORDER BY a.data_criacao DESC, a.id_anuncio DESC",
            parametros
        );

        res.json(linhas.map(linha => formatarAnuncio(req, linha)));

    } catch (erro) {

        console.error("Erro ao listar anúncios:", erro);
        res.status(500).json({ mensagem: "Erro ao listar anúncios." });

    }

});

// Anúncios do usuário logado (declarada antes de /anuncios/:id)
app.get("/meus-anuncios", autenticar, async (req, res) => {

    try {

        const [linhas] = await banco.execute(
            SELECT_ANUNCIOS +
            " WHERE a.id_usuario = ? ORDER BY a.data_criacao DESC, a.id_anuncio DESC",
            [req.id_usuario]
        );

        res.json(linhas.map(linha => formatarAnuncio(req, linha)));

    } catch (erro) {

        console.error("Erro ao listar meus anúncios:", erro);
        res.status(500).json({ mensagem: "Erro ao listar seus anúncios." });

    }

});

app.get("/anuncios/:id", async (req, res) => {

    try {

        const [linhas] = await banco.execute(
            SELECT_ANUNCIOS + " WHERE a.id_anuncio = ?",
            [Number(req.params.id) || 0]
        );

        if (linhas.length === 0) {
            return res.status(404).json({ mensagem: "Anúncio não encontrado." });
        }

        res.json(formatarAnuncio(req, linhas[0]));

    } catch (erro) {

        console.error("Erro ao buscar anúncio:", erro);
        res.status(500).json({ mensagem: "Erro ao buscar anúncio." });

    }

});

app.post("/anuncios", autenticar, async (req, res) => {

    let caminhoImagem = null;

    try {

        const corpo = req.body || {};
        const titulo = textoLimpo(corpo.titulo);
        const categoria = textoLimpo(corpo.categoria);
        const descricao = textoLimpo(corpo.descricao);
        const conservacao = textoLimpo(corpo.conservacao);
        const tipo = textoLimpo(corpo.tipo) || "DOACAO";

        if (!titulo || !categoria || !descricao) {
            return res.status(400).json({
                mensagem: "Preencha o nome, a categoria e a descrição."
            });
        }

        if (titulo.length > 100) {
            return res.status(400).json({
                mensagem: "O nome do produto deve ter no máximo 100 caracteres."
            });
        }

        if (descricao.length > 2000) {
            return res.status(400).json({
                mensagem: "A descrição deve ter no máximo 2000 caracteres."
            });
        }

        if (!CATEGORIAS.includes(categoria)) {
            return res.status(400).json({ mensagem: "Categoria inválida." });
        }

        if (!TIPOS.includes(tipo)) {
            return res.status(400).json({ mensagem: "Tipo de anúncio inválido." });
        }

        if (conservacao && !CONSERVACOES.includes(conservacao)) {
            return res.status(400).json({
                mensagem: "Estado de conservação inválido."
            });
        }

        if (corpo.imagem) {
            caminhoImagem = salvarImagem(corpo.imagem);
        }

        const [resultado] = await banco.execute(
            `INSERT INTO anuncios
            (id_usuario, titulo, categoria, tipo, descricao, conservacao, imagem)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                req.id_usuario,
                titulo,
                categoria,
                tipo,
                descricao,
                conservacao || null,
                caminhoImagem
            ]
        );

        res.status(201).json({
            mensagem: "Anúncio publicado com sucesso!",
            id_anuncio: resultado.insertId
        });

    } catch (erro) {

        // Não deixa imagem órfã se algo falhou depois de salvar o arquivo
        removerImagem(caminhoImagem);

        if (erro instanceof ErroHttp) {
            return res.status(erro.status).json({ mensagem: erro.message });
        }

        console.error("Erro ao publicar anúncio:", erro);
        res.status(500).json({ mensagem: "Erro ao publicar anúncio." });

    }

});

app.delete("/anuncios/:id", autenticar, async (req, res) => {

    try {

        const id_anuncio = Number(req.params.id) || 0;

        const [linhas] = await banco.execute(
            "SELECT id_usuario, imagem FROM anuncios WHERE id_anuncio = ?",
            [id_anuncio]
        );

        if (linhas.length === 0) {
            return res.status(404).json({ mensagem: "Anúncio não encontrado." });
        }

        if (linhas[0].id_usuario !== req.id_usuario) {
            return res.status(403).json({
                mensagem: "Você só pode excluir os seus próprios anúncios."
            });
        }

        const imagemAntiga = linhas[0].imagem;

        await banco.execute(
            "DELETE FROM anuncios WHERE id_anuncio = ? AND id_usuario = ?",
            [id_anuncio, req.id_usuario]
        );

        removerImagem(imagemAntiga);

        res.json({ mensagem: "Anúncio excluído com sucesso!" });

    } catch (erro) {

        console.error("Erro ao excluir anúncio:", erro);
        res.status(500).json({ mensagem: "Erro ao excluir anúncio." });

    }

});

// ======================================
// ARQUIVOS ESTÁTICOS
// ======================================
// Permite abrir o site em http://localhost:3000/home.html.
// Somente o necessário é exposto (nunca a pasta backend).

app.use("/uploads", express.static(PASTA_UPLOADS));
app.use("/js", express.static(path.join(PASTA_FRONT, "js")));
app.use("/imagens", express.static(path.join(PASTA_FRONT, "imagens")));

app.get("/style.css", (req, res) => {
    res.sendFile(path.join(PASTA_FRONT, "style.css"));
});

["home", "login", "registrar", "cadastro", "consulta", "perfil", "sobre"].forEach(pagina => {
    app.get(`/${pagina}.html`, (req, res) => {
        res.sendFile(path.join(PASTA_FRONT, `${pagina}.html`));
    });
});

// ======================================
// TRATAMENTO DE ERROS GERAIS
// ======================================

app.use((req, res) => {
    res.status(404).json({ mensagem: "Rota não encontrada." });
});

app.use((erro, req, res, next) => {

    if (erro.type === "entity.too.large") {
        return res.status(413).json({
            mensagem: "Os dados enviados são grandes demais (imagem acima de 5 MB?)."
        });
    }

    if (erro.type === "entity.parse.failed") {
        return res.status(400).json({ mensagem: "JSON inválido." });
    }

    console.error("Erro inesperado:", erro);
    res.status(500).json({ mensagem: "Erro interno do servidor." });

});

// ======================================
// INICIAR SERVIDOR
// ======================================

prepararBanco()
    .catch(erro => {
        console.error("ERRO AO PREPARAR O BANCO DE DADOS:", erro.message);
        console.error("Verifique se o MySQL está rodando e se usuário/senha estão corretos.");
    })
    .finally(() => {

        const servidor = app.listen(PORTA);

        servidor.on("listening", () => {
            console.log("Servidor ReUse iniciado na porta " + PORTA);
            console.log("Site servido a partir da pasta: " + path.resolve(PASTA_FRONT));
            console.log("Abra no navegador: http://localhost:" + PORTA + "/home.html");
        });

        servidor.on("error", erro => {

            if (erro.code === "EADDRINUSE") {
                console.error("");
                console.error("ERRO: a porta " + PORTA + " já está em uso.");
                console.error("Provavelmente há um servidor ReUse ANTIGO ainda aberto em outra janela.");
                console.error("Feche as outras janelas do terminal (ou rode: taskkill /F /IM node.exe) e tente de novo.");
            } else {
                console.error("Erro ao iniciar o servidor:", erro.message);
            }

            process.exit(1);

        });

    });
