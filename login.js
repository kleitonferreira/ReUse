
// Localiza o formulário
const formulario = document.getElementById("formLogin");

// Detecta quando o usuário envia o formulário
formulario.addEventListener("submit", async function(event) {

    // Impede a página de recarregar
    event.preventDefault();

    const email = document.getElementById("email").value.trim();
    const senha = document.getElementById("senha").value;

    try {

        // Envia os dados para o backend
        const resposta = await fetch("http://localhost:3000/login", {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                email_usuario: email,
                senha_usuario: senha
            })

        });

        const resultado = await resposta.json();

        if (!resposta.ok) {
            alert(resultado.mensagem);
            return;
        }

        // Guarda a sessão para as demais páginas
        localStorage.setItem("reuse_token", resultado.token);
        localStorage.setItem("reuse_usuario", JSON.stringify(resultado.usuario));

        window.location.href = "home.html";

    } catch (erro) {

        console.error("Erro:", erro);

        alert("Não foi possível conectar ao servidor.");

    }

});
