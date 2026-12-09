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
            <td>Dados técnicos (endereço IP, tipo de browser)</td>
            <td>Entregar as páginas e os mapas e proteger o serviço</td>
            <td>Interesse legítimo em manter o serviço a funcionar e seguro</td>
            <td>Não os guardamos; os fornecedores abaixo podem registá-los temporariamente</td>
          </tr>
        </tbody>
      </table>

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
          <strong>Fornecedor de alojamento</strong> do {appName}, que processa os pedidos feitos ao nosso servidor.
        </li>
      </ul>

      <h2>3. Cookies</h2>
      <p>O {appName} não usa cookies: nem de sessão, nem de análise, nem de publicidade.</p>

      <h2>4. Os teus direitos</h2>
      <p>
        Tens direito de acesso, retificação, apagamento, limitação, portabilidade e oposição ao tratamento dos teus
        dados, e podes retirar o consentimento (por exemplo, à localização) a qualquer momento. Para exerceres estes direitos, contacta{' '}
        {contactEmail}. Também podes apresentar reclamação à Comissão Nacional de Proteção de Dados (
        <a href="https://www.cnpd.pt" target="_blank" rel="noreferrer">
          cnpd.pt
        </a>
        ).
      </p>

      <h2>5. Segurança</h2>
      <p>A comunicação com o {appName} é cifrada (HTTPS).</p>

      <h2>6. Alterações</h2>
      <p>
        Se esta política mudar, atualizamos a data no topo da página. Alterações importantes, como novos dados
        tratados, serão assinaladas na app.
      </p>
    </>
  );
}
