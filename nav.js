
// Menu do topo: quando o usuário está logado, os botões
// "Entrar" e "Cadastrar" somem e aparece o botão "Sair".

(function () {

    const token = localStorage.getItem("reuse_token");

    if (!token) {
        return;
    }

    // Confere se o token ainda não expirou (a data de validade vai dentro dele)
    let logado = false;

    try {
        const corpo = token.split(".")[0].replace(/-/g, "+").replace(/_/g, "/");
        logado = JSON.parse(atob(corpo)).exp > Date.now();
    } catch (erro) {
        logado = false;
    }

    if (!logado) {
        localStorage.removeItem("reuse_token");
        localStorage.removeItem("reuse_usuario");
        return;
    }

    const area = document.querySelector(".AreaLogin .botoes");

    if (!area) {
        return;
    }

    area.innerHTML = "";

    const sair = document.createElement("a");
    sair.href = "#";
    sair.classList.add("btn", "btn-outline");
    sair.textContent = "Sair";

    sair.addEventListener("click", function (event) {
        event.preventDefault();
        localStorage.removeItem("reuse_token");
        localStorage.removeItem("reuse_usuario");
        window.location.href = "home.html";
    });

    area.appendChild(sair);

})();
