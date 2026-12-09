import { LEGAL } from './config';

export function Privacy() {
  const { appName, contactEmail, lastUpdated } = LEGAL;
  return (
    <>
      <h1>Política de Privacidade</h1>
      <p className="legal-updated">Última atualização: {lastUpdated}</p>

      <p>
        Esta política explica que dados pessoais o {appName} trata, para quê e quais são os teus direitos, nos termos
        do Regulamento Geral sobre a Proteção de Dados (RGPD). Em resumo: <strong>não guardamos histórico, não temos
        contas de utilizador, não usamos publicidade nem ferramentas de análise e não vendemos dados.</strong>
      </p>

      <h2>1. Que dados tratamos e porquê</h2>
      <table>
        <thead>
          <tr>
            <th>Dados</th>
            <th>Finalidade</th>
            <th>Base legal</th>
            <th>Conservação</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Ponto de partida e preferências da volta (atividade, distância, desnível)</td>
            <td>Calcular as voltas que pedes</td>
            <td>Execução do serviço que pedes (art. 6.º, n.º 1, al. b) do RGPD)</td>
            <td>Só durante o cálculo; não é guardado</td>
          </tr>
          <tr>
            <td>Localização do dispositivo (só se carregares em "Usar a minha localização")</td>
            <td>Definir o ponto de partida</td>
            <td>Consentimento, dado através da permissão do browser</td>
            <td>Fica no teu browser; ao servidor só chega como ponto de partida</td>
          </tr>
          <tr>
            <td>
              Dados do Strava (só se ligares a conta): nome, ID de atleta, tokens de acesso e traçado resumido das
              últimas atividades (até 1000)
            </td>
            <td>Mostrar a percentagem de estradas novas de cada volta e, se quiseres, dar-lhes preferência</td>
            <td>Consentimento (art. 6.º, n.º 1, al. a) do RGPD)</td>
            <td>Em memória no servidor, até carregares em "Desligar", até a sessão expirar (7 dias) ou até o servidor reiniciar</td>
          </tr>
          <tr>
            <td>Dados técnicos (endereço IP, tipo de browser)</td>
            <td>Entregar as páginas e os mapas e proteger o serviço</td>
            <td>Interesse legítimo em manter o serviço a funcionar e seguro</td>
            <td>Não os guardamos; os fornecedores abaixo podem registá-los temporariamente</td>
          </tr>
        </tbody>
      </table>
      <p>
        Os traçados do Strava são convertidos numa grelha de "estradas conhecidas" e usados <strong>apenas</strong>{' '}
        para esta funcionalidade. Nunca são mostrados a outras pessoas, partilhados ou usados para outro fim.
      </p>

      <h2>2. Serviços de terceiros</h2>
      <ul>
        <li>
          <strong>BRouter</strong> (brouter.de): recebe, a partir do nosso servidor, as coordenadas dos pontos da volta
          (incluindo o ponto de partida) para calcular o percurso. O teu IP não lhe é enviado.
        </li>
        <li>
          <strong>OpenFreeMap</strong> (openfreemap.org): o teu browser descarrega diretamente as imagens do mapa, pelo
          que este serviço vê o teu endereço IP.
        </li>
        <li>
          <strong>Strava</strong> (strava.com): só se decidires ligar a conta. A autorização é feita no site do Strava,
          que tem a sua própria política de privacidade.
        </li>
        <li>
          <strong>Fornecedor de alojamento</strong> do {appName}, que processa os pedidos feitos ao nosso servidor.
        </li>
      </ul>

      <h2>3. Cookies</h2>
      <p>Usamos apenas cookies estritamente necessários, que por isso não exigem consentimento:</p>
      <ul>
        <li>
          <code>rr_sid</code>: mantém a tua sessão do Strava (até 7 dias). Só é criado se ligares a conta.
        </li>
        <li>
          <code>rr_oauth_state</code>: proteção de segurança durante a ligação ao Strava (10 minutos).
        </li>
      </ul>
      <p>Não usamos cookies de análise, de publicidade nem de terceiros.</p>

      <h2>4. Retirar o consentimento do Strava</h2>
      <p>
        Podes desligar o Strava a qualquer momento no botão "Desligar", que apaga de imediato os teus dados do Strava
        do nosso servidor. Também podes revogar o acesso nas definições do Strava, em{' '}
        <a href="https://www.strava.com/settings/apps" target="_blank" rel="noreferrer">
          strava.com/settings/apps
        </a>
        .
      </p>

      <h2>5. Os teus direitos</h2>
      <p>
        Tens direito de acesso, retificação, apagamento, limitação, portabilidade e oposição ao tratamento dos teus
        dados, e podes retirar o consentimento a qualquer momento. Para exerceres estes direitos, contacta{' '}
        {contactEmail}. Também podes apresentar reclamação à Comissão Nacional de Proteção de Dados (
        <a href="https://www.cnpd.pt" target="_blank" rel="noreferrer">
          cnpd.pt
        </a>
        ).
      </p>

      <h2>6. Segurança</h2>
      <p>
        Em produção, a comunicação é cifrada (HTTPS). Os cookies de sessão não são acessíveis por JavaScript e os tokens
        do Strava nunca são enviados para o browser.
      </p>

      <h2>7. Alterações</h2>
      <p>
        Se esta política mudar, atualizamos a data no topo da página. Alterações importantes, como novos dados
        tratados, serão assinaladas na app.
      </p>
    </>
  );
}
