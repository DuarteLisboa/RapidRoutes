import { LEGAL } from './config';

export function Terms() {
  const { appName, contactEmail, lastUpdated } = LEGAL;
  return (
    <>
      <h1>Termos de Utilização</h1>
      <p className="legal-updated">Última atualização: {lastUpdated}</p>

      <h2>1. Aceitação</h2>
      <p>
        Ao usares o {appName} aceitas estes Termos de Utilização e a nossa{' '}
        <a href="#/privacidade">Política de Privacidade</a>. Se não concordares, não uses o serviço.
      </p>

      <h2>2. O serviço</h2>
      <p>
        O {appName} gera automaticamente sugestões de voltas circulares para treinos de ciclismo e corrida, a partir de
        dados abertos do OpenStreetMap. O serviço é gratuito e pode ser alterado, suspenso ou descontinuado a qualquer
        momento, sem aviso prévio.
      </p>

      <h2>3. Segurança: lê com atenção</h2>
      <p>
        As voltas são <strong>calculadas por um algoritmo</strong> e não são verificadas por ninguém. Podem incluir
        estradas com muito trânsito, sem bermas ou perigosas, caminhos privados, fechados ou em obras, trilhos
        inadequados para a tua atividade ou nível, e zonas sem iluminação ou sem rede móvel.
      </p>
      <p>És o único responsável pela tua segurança. Antes e durante o treino deves:</p>
      <ul>
        <li>rever o percurso e confirmar que é adequado e permitido;</li>
        <li>cumprir o Código da Estrada e a sinalização, que prevalecem sempre sobre o percurso sugerido;</li>
        <li>usar o equipamento adequado (capacete, luzes, roupa visível);</li>
        <li>avaliar a tua condição física e as condições meteorológicas.</li>
      </ul>
      <p>
        A distância, o desnível e o tempo apresentados são <strong>estimativas</strong> e podem diferir da realidade.
      </p>

      <h2>4. Utilização aceitável</h2>
      <p>
        Não podes usar o serviço de forma que o sobrecarregue ou prejudique, por exemplo com pedidos automáticos em
        massa (scraping), nem tentar contornar as suas medidas de segurança.
      </p>

      <h2>5. Ligação ao Strava</h2>
      <p>
        A ligação ao Strava é opcional e só de leitura: o {appName} nunca publica nem altera nada na tua conta. A
        utilização do Strava está sujeita aos termos do próprio Strava. O {appName} não é afiliado, patrocinado nem
        aprovado pela Strava, Inc., pela Garmin ou pelo Komoot. Os nomes destas empresas e produtos são marcas dos
        respetivos titulares.
      </p>

      <h2>6. Dados de terceiros</h2>
      <p>
        Os mapas e as rotas usam dados ©{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          contribuidores do OpenStreetMap
        </a>
        , disponíveis sob a licença ODbL. Os ficheiros GPX exportados contêm dados derivados do OpenStreetMap. Se os
        partilhares publicamente, mantém essa atribuição.
      </p>

      <h2>7. Isenção de garantias e responsabilidade</h2>
      <p>
        O serviço é fornecido "tal como está", sem garantias de qualquer tipo, incluindo de exatidão, disponibilidade
        ou adequação a um fim específico. Na medida máxima permitida por lei, o {appName} não é responsável por danos,
        lesões ou perdas resultantes da utilização do serviço ou dos percursos sugeridos. Nada nestes termos limita
        direitos que a lei te garanta enquanto consumidor.
      </p>

      <h2>8. Alterações</h2>
      <p>
        Podemos atualizar estes termos. A data da última atualização aparece no topo desta página. Se continuares a
        usar o serviço depois de uma alteração, isso significa que aceitas a nova versão.
      </p>

      <h2>9. Lei aplicável e contacto</h2>
      <p>
        Estes termos regem-se pela lei portuguesa. Para qualquer questão, contacta-nos através de {contactEmail}.
      </p>
    </>
  );
}
