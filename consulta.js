
// Anúncios carregados do banco de dados (MySQL) através do backend
const API = "http://localhost:3000";
let anuncios = [];

const listaAnuncios = document.getElementById("listaAnuncios");



function mostrarAnuncios(lista) {

    // Limpa os cards anteriores
    listaAnuncios.innerHTML = "";

    if (lista.length === 0) {
        listaAnuncios.textContent = "Nenhum anúncio encontrado.";
        return;
    }

    lista.forEach(anuncio => {

        const card = document.createElement("article");
        card.classList.add("card-anuncio");

        // Área da imagem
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

        // Conteúdo do card
        const conteudo = document.createElement("div");
        conteudo.classList.add("conteudo-card");

        const tipo = document.createElement("span");
        tipo.classList.add("tipo-anuncio");
        tipo.textContent = anuncio.tipo === "DOACAO"
            ? "DOAÇÃO"
            : "NECESSIDADE";

        const titulo = document.createElement("h2");
        titulo.textContent = anuncio.titulo;

        const descricao = document.createElement("p");
        descricao.textContent = anuncio.descricao;

        conteudo.appendChild(tipo);
        conteudo.appendChild(titulo);
        conteudo.appendChild(descricao);

        if (anuncio.conservacao) {
            const conservacao = document.createElement("p");
            conservacao.textContent =
                "Conservação: " + anuncio.conservacao;

            conteudo.appendChild(conservacao);
        }

        card.appendChild(conteudo);

        listaAnuncios.appendChild(card);

    });
}



async function carregarAnuncios() {

    try {

        const resposta = await fetch(API + "/anuncios");

        if (!resposta.ok) {
            throw new Error("Erro " + resposta.status);
        }

        anuncios = await resposta.json();
        filtrarAnuncios();

    } catch (erro) {

        console.error("Erro ao carregar anúncios:", erro);
        listaAnuncios.textContent = "Não foi possível carregar os anúncios.";

    }

}


// Pesquisa e filtros
const pesquisa = document.getElementById("pesquisa");
const filtroTipo = document.getElementById("filtroTipo");
const filtroCategoria = document.getElementById("filtroCategoria");

function filtrarAnuncios() {

    const termo = pesquisa.value.toLowerCase();
    const tipoSelecionado = filtroTipo.value;
    const categoriaSelecionada = filtroCategoria.value;

    const resultado = anuncios.filter(anuncio => {

        const correspondeNome =
            anuncio.titulo.toLowerCase().includes(termo);

        const correspondeTipo =
            tipoSelecionado === "" ||
            anuncio.tipo === tipoSelecionado;

        const correspondeCategoria =
            categoriaSelecionada === "" ||
            anuncio.categoria === categoriaSelecionada;

        return correspondeNome &&
               correspondeTipo &&
               correspondeCategoria;
    });

    mostrarAnuncios(resultado);
}

pesquisa.addEventListener("input", filtrarAnuncios);
filtroTipo.addEventListener("change", filtrarAnuncios);
filtroCategoria.addEventListener("change", filtrarAnuncios);

carregarAnuncios();
