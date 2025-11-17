import { getAuth } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, collection, query, onSnapshot, orderBy, where, doc } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

// Variável global para armazenar a instância do Firestore (definida em main.js)
let db;
// Variável global para armazenar a instância de Autenticação (definida em main.js)
let auth;
// Variável global para armazenar o ID do App (definida em main.js)
let appId;
// Variável global para armazenar o ID do utilizador (definida em main.js)
let userId;

// Função para injetar o HTML da página de Administração
export const getAdminHTML = () => {
    // O ID do utilizador e do App serão preenchidos quando initAdminDashboard for chamado.
    return `
        <section id="admin-section" class="admin-section container mt-10">
            <h2 class="text-3xl">Painel de Administração da Comunidade</h2>
            <p class="subtitle">Visualização e gestão em tempo real dos registos de Voluntários e Doadores.</p>

            <div class="user-info-box">
                <p><strong>Atenção:</strong> Os dados abaixo são armazenados no caminho <code>/artifacts/$\{appId}/users/$\{userId}/...</code>. O seu ID é o identificador de segurança para aceder a estes dados.</p>
                <!-- O ID será injetado após a inicialização -->
                <div class="user-id-tag" id="admin-user-id"></div> 
                <p class="warning-text">Lembre-se: Use a API do Gemini com o Google Search para analisar e gerar relatórios a partir destes dados em tempo real!</p>
            </div>

            <div class="admin-dashboard">
                
                <!-- Bloco de Voluntários -->
                <div class="data-block">
                    <h3><i class="fas fa-handshake mr-2"></i> Registos de Voluntários</h3>
                    <div id="voluntarios-container" class="data-list-container">
                        <div class="loading-indicator">A carregar dados dos voluntários...</div>
                    </div>
                </div>

                <!-- Bloco de Doadores -->
                <div class="data-block">
                    <h3><i class="fas fa-heart mr-2"></i> Registos de Doadores</h3>
                    <div id="doadores-container" class="data-list-container">
                        <div class="loading-indicator">A carregar dados dos doadores...</div>
                    </div>
                </div>
            </div>
        </section>
    `;
};

// Função para renderizar um item de dados na lista
const renderDataItem = (data, type) => {
    // Determina a cor da barra lateral e o ícone com base no tipo
    const itemClass = type === 'voluntario' ? 'voluntario-item' : 'doador-item';
    const icon = type === 'voluntario' ? '<i class="fas fa-person-running mr-1 text-blue-600"></i>' : '<i class="fas fa-money-bill-transfer mr-1 text-green-600"></i>';

    let bodyHTML = '';
    
    if (type === 'voluntario') {
        bodyHTML = `
            <p><i class="fas fa-calendar mr-1"></i> Disponibilidade: ${data.disponibilidade}</p>
            <p><i class="fas fa-briefcase mr-1"></i> Área de Interesse: ${data.areaInteresse}</p>
        `;
    } else { // doador
        bodyHTML = `
            <p><i class="fas fa-dollar-sign mr-1"></i> Tipo de Apoio: ${data.tipoApoio}</p>
            <p><i class="fas fa-phone mr-1"></i> Telefone: ${data.telefone}</p>
        `;
    }
    
    // Formata a data para leitura (se existir)
    const date = data.dataRegisto ? new Date(data.dataRegisto) : new Date();
    const formattedDate = date.toLocaleDateString('pt-PT', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

    return `
        <li class="data-item ${itemClass}">
            <div class="item-header flex justify-between items-center mb-1">
                <strong class="text-lg">${icon} ${data.nome}</strong>
                <span class="text-sm text-gray-500">${formattedDate}</span>
            </div>
            <div class="item-body">
                ${bodyHTML}
                <p class="message-preview mt-2 truncate">"${data.mensagem.substring(0, 70)}..."</p>
            </div>
        </li>
    `;
};


// Função principal para ligar os listeners do Firestore e atualizar o DOM
export const initAdminDashboard = () => {
    // Atrasar a obtenção das referências até que o router.js chame initAdminDashboard
    db = getFirestore();
    auth = getAuth();
    
    // As referências globais (appId e userId) são definidas em main.js
    // Acessamos as variáveis globais que esperamos que main.js tenha definido
    appId = typeof window.__global_app_id !== 'undefined' ? window.__global_app_id : 'default-app-id';
    userId = auth.currentUser?.uid || 'anonimo'; 

    // Injeta o userId na caixa de informação
    const userIdElement = document.getElementById('admin-user-id');
    if (userIdElement) {
        userIdElement.innerHTML = `<strong>ID do Utilizador (Admin):</strong> ${userId}`;
    }

    const voluntariosContainer = document.getElementById('voluntarios-container');
    const doadoresContainer = document.getElementById('doadores-container');

    if (!voluntariosContainer || !doadoresContainer || userId === 'anonimo') {
        if (userId === 'anonimo') {
             // Isto só deve acontecer se a autenticação falhar, mas é uma salvaguarda.
             const content = `<p class="no-data text-red-500 font-bold p-4">Erro de Autenticação: Painel de Admin não pode carregar sem um ID de Utilizador válido. Verifique o log.</p>`;
             if (voluntariosContainer) voluntariosContainer.innerHTML = content;
             if (doadoresContainer) doadoresContainer.innerHTML = content;
        }
        console.error("ERRO: Elementos do contentor Admin não encontrados ou UserId ausente.");
        return;
    }


    // ----------------------------------------------------
    // 1. OUVINTE EM TEMPO REAL PARA VOLUNTÁRIOS
    // Caminho da Coleção Privada: /artifacts/{appId}/users/{userId}/voluntarios
    const qVoluntarios = collection(db, `artifacts/${appId}/users/${userId}/voluntarios`);

    onSnapshot(qVoluntarios, (snapshot) => {
        let htmlContent = '';
        if (snapshot.empty) {
            htmlContent = '<p class="no-data">Nenhum registo de voluntário encontrado.</p>';
        } else {
            // Ordena os dados por data de registo (do mais recente para o mais antigo)
            const sortedDocs = snapshot.docs.sort((a, b) => {
                const dateA = new Date(a.data().dataRegisto);
                const dateB = new Date(b.data().dataRegisto);
                return dateB - dateA; // Decrescente
            });

            const items = sortedDocs.map(doc => renderDataItem(doc.data(), 'voluntario'));
            htmlContent = `<ul class="data-list">${items.join('')}</ul>`;
        }
        voluntariosContainer.innerHTML = htmlContent;
    }, (error) => {
        console.error("Erro ao obter voluntários: ", error);
        voluntariosContainer.innerHTML = `<p class="no-data text-red-500">Erro de carregamento: ${error.message}</p>`;
    });


    // ----------------------------------------------------
    // 2. OUVINTE EM TEMPO REAL PARA DOADORES
    // Caminho da Coleção Privada: /artifacts/{appId}/users/{userId}/doadores
    const qDoadores = collection(db, `artifacts/${appId}/users/${userId}/doadores`);

    onSnapshot(qDoadores, (snapshot) => {
        let htmlContent = '';
        if (snapshot.empty) {
            htmlContent = '<p class="no-data">Nenhum registo de doador/apoio encontrado.</p>';
        } else {
            // Ordena os dados por data de registo (do mais recente para o mais antigo)
            const sortedDocs = snapshot.docs.sort((a, b) => {
                const dateA = new Date(a.data().dataRegisto);
                const dateB = new Date(b.data().dataRegisto);
                return dateB - dateA; // Decrescente
            });

            const items = sortedDocs.map(doc => renderDataItem(doc.data(), 'doador'));
            htmlContent = `<ul class="data-list">${items.join('')}</ul>`;
        }
        doadoresContainer.innerHTML = htmlContent;
    }, (error) => {
        console.error("Erro ao obter doadores: ", error);
        doadoresContainer.innerHTML = `<p class="no-data text-red-500">Erro de carregamento: ${error.message}</p>`;
    });
};