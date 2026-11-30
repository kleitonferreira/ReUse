
// Cadastro de novo anúncio (doação)

const API = "http://localhost:3000";

const formulario = document.getElementById("formAnuncio");
const inputImagem = document.getElementById("imagem");
const previewImagem = document.getElementById("previewImagem");

const token = localStorage.getItem("reuse_token");

if (!token) {
    alert("Faça login para publicar um anúncio.");
    window.location.href = "login.html";
}

// Imagem escolhida (em base64), enviada junto com o anúncio
let imagemBase64 = "";

// Mostra uma prévia da imagem escolhida
inputImagem.addEventListener("change", function() {

    previewImagem.innerHTML = "";
    imagemBase64 = "";

    const arquivo = inputImagem.files[0];

    if (!arquivo) {
        return;
    }

    if (!arquivo.type.startsWith("image/")) {
        alert("Selecione um arquivo de imagem válido.");
        inputImagem.value = "";
        return;
    }

    if (arquivo.size > 5 * 1024 * 1024) {
        alert("A imagem deve ter no máximo 5 MB.");
        inputImagem.value = "";
        return;
    }

    const leitor = new FileReader();

    leitor.onload = function() {

        imagemBase64 = leitor.result;

        const preview = document.createElement("img");
        preview.src = leitor.result;
        preview.alt = "Prévia da imagem";
        preview.style.maxWidth = "200px";

        previewImagem.appendChild(preview);

    };

    leitor.readAsDataURL(arquivo);

});

formulario.addEventListener("submit", async function(event) {

    event.preventDefault();

    try {

        const resposta = await fetch(API + "/anuncios", {

            method: "POST",

            headers: {
                "Content-Type": "application/json",
                "Authorization": "Bearer " + token
            },

            body: JSON.stringify({
                titulo: document.getElementById("titulo").value.trim(),
                categoria: document.getElementById("categoria").value,
                descricao: document.getElementById("descricao").value.trim(),
                conservacao: document.getElementById("conservacao").value,
                tipo: "DOACAO",
                imagem: imagemBase64
            })

        });

        const resultado = await resposta.json();

        if (resposta.status === 401) {
            localStorage.removeItem("reuse_token");
            localStorage.removeItem("reuse_usuario");
            alert(resultado.mensagem);
            window.location.href = "login.html";
            return;
        }

        if (!resposta.ok) {
            alert(resultado.mensagem);
            return;
        }

        alert(resultado.mensagem);

        formulario.reset();
        previewImagem.innerHTML = "";
        imagemBase64 = "";

        window.location.href = "consulta.html";

    } catch (erro) {

        console.error("Erro:", erro);

        alert("Não foi possível conectar ao servidor.");

    }

});
