
console.log("JavaScript de registro carregado!");

// Localiza o formulário
const formulario = document.getElementById("formRegistro");

// Detecta quando o usuário envia o formulário
formulario.addEventListener("submit", async function(event) {

    // Impede a página de recarregar
    event.preventDefault();

    // Captura os dados digitados
    const nome = document.getElementById("nome").value.trim();
    const email = document.getElementById("email").value.trim();
    const telefone = document.getElementById("telefone").value.trim();

    const senha = document.getElementById("senha").value;
    const confirmarSenha = document.getElementById("confirmarSenha").value;

    // Confere se as senhas são iguais
    if (senha !== confirmarSenha) {
        alert("As senhas não coincidem!");
        return;
    }

    try {

        // Envia os dados para o backend
        const resposta = await fetch("http://localhost:3000/usuarios", {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                nome_usuario: nome,
                email_usuario: email,
                telefone_usuario: telefone,
                senha_usuario: senha
            })

        });

        // Recebe a resposta do backend
        const resultado = await resposta.json();

        if (!resposta.ok) {
            alert(resultado.mensagem);
            return;
        }

        alert(resultado.mensagem);

        formulario.reset();

        window.location.href = "login.html";

    } catch (erro) {

        console.error("Erro:", erro);

        alert("Não foi possível conectar ao servidor.");

    }

});
