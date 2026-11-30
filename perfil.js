
// ELEMENTOS DA TELA

const API = "http://localhost:3000";

const inputFoto = document.getElementById("inputFoto");
const fotoPerfil = document.getElementById("fotoPerfil");

const botaoEditar = document.getElementById("botaoEditar");
const botaoSalvar = document.getElementById("botaoSalvar");

const formulario = document.getElementById("formPerfil");

const campos = formulario.querySelectorAll("input");

const listaMeusAnuncios = document.getElementById("listaMeusAnuncios");


// SESSÃO DO USUÁRIO (token salvo no login)

const token = localStorage.getItem("reuse_token");

if (!token) {
    alert("Faça login para acessar o seu perfil.");
    window.location.href = "login.html";
}

let sessaoJaTratada = false;

function sessaoExpirada() {

    if (sessaoJaTratada) {
        return;
    }

    sessaoJaTratada = true;

    localStorage.removeItem("reuse_token");
    localStorage.removeItem("reuse_usuario");
    alert("Sua sessão expirou. Faça login novamente.");
    window.location.href = "login.html";
}

// Faz uma requisição já enviando o token
async function chamarApi(caminho, opcoes = {}) {

    const resposta = await fetch(API + caminho, {
        ...opcoes,
        headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + token
        }
    });

    if (resposta.status === 401) {
        sessaoExpirada();
        throw new Error("Sessão expirada");
    }

    const dados = await resposta.json();

    if (!resposta.ok) {
        throw new Error(dados.mensagem || "Erro na requisição.");
    }

    return dados;
}


// DADOS DO USUÁRIO (vêm do MySQL através da API)

let usuario = {
    nome: "",
    email: "",
    telefone: "",
    cidade: ""
};

function converterUsuario(dados) {
    return {
        nome: dados.nome_usuario,
        email: dados.email_usuario,
        telefone: dados.telefone,
        cidade: dados.cidade
    };
}


// PREENCHER OS CAMPOS

function carregarPerfil(dados) {

    document.getElementById("nomePerfil").textContent = dados.nome;
    document.getElementById("emailPerfil").textContent = dados.email;

    document.getElementById("nome").value = dados.nome;
    document.getElementById("email").value = dados.email;
    document.getElementById("telefone").value = dados.telefone;
    document.getElementById("cidade").value = dados.cidade;

}

async function buscarPerfil() {

    try {

        const dados = await chamarApi("/perfil");

        usuario = converterUsuario(dados);
        carregarPerfil(usuario);

        if (dados.foto_perfil) {
            fotoPerfil.src = dados.foto_perfil;
        }

    } catch (erro) {
        console.error("Erro ao carregar perfil:", erro);
    }

}


// HABILITAR EDIÇÃO

botaoEditar.addEventListener("click", function() {

    campos.forEach(function(campo) {
        campo.disabled = false;
    });

    botaoEditar.hidden = true;
    botaoSalvar.hidden = false;

});


// SALVAR ALTERAÇÕES

formulario.addEventListener("submit", async function(event) {

    event.preventDefault();

    try {

        const resultado = await chamarApi("/perfil", {
            method: "PUT",
            body: JSON.stringify({
                nome_usuario: document.getElementById("nome").value,
                email_usuario: document.getElementById("email").value,
                telefone: document.getElementById("telefone").value,
                cidade: document.getElementById("cidade").value
            })
        });

        usuario = converterUsuario(resultado.usuario);
        carregarPerfil(usuario);

        campos.forEach(function(campo) {
            campo.disabled = true;
        });

        botaoEditar.hidden = false;
        botaoSalvar.hidden = true;

        alert("Perfil atualizado!");

    } catch (erro) {

        alert(erro.message);

    }

});


// ALTERAR FOTO DE PERFIL

inputFoto.addEventListener("change", function() {

    const arquivo = inputFoto.files[0];

    if (!arquivo) {
        return;
    }

    if (!arquivo.type.startsWith("image/")) {
        alert("Selecione um arquivo de imagem válido.");
        inputFoto.value = "";
        return;
    }

    if (arquivo.size > 5 * 1024 * 1024) {
        alert("A imagem deve ter no máximo 5 MB.");
        inputFoto.value = "";
        return;
    }

    const leitor = new FileReader();

    leitor.onload = async function() {

        try {

            const resultado = await chamarApi("/perfil/foto", {
                method: "PUT",
                body: JSON.stringify({ imagem: leitor.result })
            });

            fotoPerfil.src = resultado.foto_perfil;

        } catch (erro) {

            alert(erro.message);

        }

    };

    leitor.readAsDataURL(arquivo);

});


// MEUS ANÚNCIOS

function mostrarMeusAnuncios(lista) {

    listaMeusAnuncios.innerHTML = "";
    listaMeusAnuncios.classList.add("lista-anuncios");

    if (lista.length === 0) {
        listaMeusAnuncios.textContent = "Você ainda não publicou nenhum anúncio.";
        return;
    }

    lista.forEach(anuncio => {

        const card = document.createElement("article");
        card.classList.add("card-anuncio");

        if (anuncio.imagem) {

            const imagem = document.createElement("img");
            imagem.src = anuncio.imagem;
            imagem.alt = anuncio.titulo;
            imagem.classList.add("imagem-anuncio");
            card.appendChild(imagem);

        } else {

            const semImagem = document.createElement("div");
            semImagem.classList.add("sem-imagem");
            semImagem.textContent = "📦";
            card.appendChild(semImagem);

        }

        const conteudo = document.createElement("div");
        conteudo.classList.add("conteudo-card");

        const tipo = document.createElement("span");
        tipo.classList.add("tipo-anuncio");
        tipo.textContent = anuncio.tipo === "DOACAO" ? "DOAÇÃO" : "NECESSIDADE";

        const titulo = document.createElement("h2");
        titulo.textContent = anuncio.titulo;

        const descricao = document.createElement("p");
        descricao.textContent = anuncio.descricao;

        conteudo.appendChild(tipo);
        conteudo.appendChild(titulo);
        conteudo.appendChild(descricao);

        const botaoExcluir = document.createElement("a");
        botaoExcluir.href = "#";
        botaoExcluir.classList.add("btn-card");
        botaoExcluir.textContent = "Excluir";

        botaoExcluir.addEventListener("click", async function(event) {

            event.preventDefault();

            if (!confirm("Deseja realmente excluir este anúncio?")) {
                return;
            }

            try {
                await chamarApi("/anuncios/" + anuncio.id_anuncio, { method: "DELETE" });
                carregarMeusAnuncios();
            } catch (erro) {
                alert(erro.message);
            }

        });

        conteudo.appendChild(botaoExcluir);
        card.appendChild(conteudo);

        listaMeusAnuncios.appendChild(card);

    });

}

async function carregarMeusAnuncios() {

    try {
        mostrarMeusAnuncios(await chamarApi("/meus-anuncios"));
    } catch (erro) {
        console.error("Erro ao carregar anúncios:", erro);
    }

}


if (token) {
    buscarPerfil();
    carregarMeusAnuncios();
}
