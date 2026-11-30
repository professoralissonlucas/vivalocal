# Especificação do projeto VivaLocal

## Contexto e objetivo

O VivaLocal é um guia turístico digital focado em Curitiba, Paraná. Ajuda visitantes a descobrir atrações e estabelecimentos, pesquisar por nome ou categoria, consultar mapas e guardar lugares para visitar. O projeto é intencionalmente estático: não possui backend, banco de dados, autenticação ou chaves de API.

## Público e experiência

- Interface em português do Brasil, responsiva e acessível.
- Busca local tolerante a acentos, nomes parciais e palavras-chave, com sugestões.
- Busca geográfica mundial para cidades, regiões e destinos.
- Feedback de carregamento, erros e buscas sem resultados.
- Navegação por categorias, filtros, detalhes, favoritos e roteiro.

## Escopo funcional atual

1. **Atrações de Curitiba:** catálogo local com 12 pontos turísticos em `data/estabelecimentos.json`. Inclui descrições, coordenadas, endereços, palavras-chave e referências de imagens e conteúdo.
2. **Estabelecimentos ao vivo:** restaurantes, bares, casas noturnas, hospedagens e locais próximos vêm do OpenStreetMap via Overpass. Consultas são limitadas a 100 registros; a interface informa quando esse limite é atingido.
3. **Busca geográfica:** Nominatim pesquisa destinos e geocodifica endereços para a busca por proximidade.
4. **Mapas e rotas:** Leaflet apresenta mapas baseados em OpenStreetMap. O OSRM calcula estimativas de rotas de carro para o roteiro.
5. **Favoritos e roteiro:** dados são salvos no `localStorage` do navegador. O roteiro permite adicionar, remover e reordenar paradas; existe uma única sequência, sem divisão por dias.
6. **Detalhes:** atrações locais têm página individual; lugares retornados pelo OpenStreetMap usam uma página genérica de detalhes.
7. **Eventos:** a categoria existe na interface, mas não consulta uma agenda oficial e não anuncia eventos futuros sem fonte confirmada.

## Tecnologias e arquitetura

- HTML5, CSS3 e JavaScript Vanilla com módulos ES.
- Sem frameworks, etapa de compilação ou dependências de backend.
- `index.html` organiza a página inicial e seus pontos de navegação.
- `css/style.css` e `css/responsive.css` definem identidade visual e adaptação a telas.
- `js/main.js` coordena busca, filtros, renderização e interações.
- `js/search.js` implementa normalização, sugestões e filtragem do catálogo local.
- `js/places-api.js` integra Overpass, Nominatim e OSRM, incluindo cache temporário.
- `js/map.js` integra os mapas Leaflet.
- `js/favorites.js` e `js/itinerary.js` encapsulam persistência local.
- `js/attraction-page.js` e `js/place-page.js` carregam páginas de detalhes.
- `data/estabelecimentos.json` contém o catálogo estático de atrações.
- `pages/atracao.html` e `pages/estabelecimento.html` são os modelos de detalhes.

## Dados e confiabilidade

Os registros do catálogo local usam campos como `id`, `nome`, `categoria`, `descricao`, `endereco`, `cidade`, `estado`, `latitude`, `longitude`, `avaliacao`, `preco`, `horarioFuncionamento`, `telefone`, `imagens` e `destaque`.

Informações ausentes não devem ser inventadas: avaliações, tarifas, horários, telefones e fotografias só são exibidos quando disponíveis na fonte. Dados do OpenStreetMap são comunitários e podem estar incompletos, incorretos ou desatualizados; devem ser confirmados com o estabelecimento.

## Restrições e dependências externas

- A execução exige servidor HTTP local; abrir `index.html` via `file://` não é suportado.
- O site pode ser hospedado no GitHub Pages usando caminhos relativos, sem build.
- Overpass, Nominatim, OSRM, Leaflet, OpenStreetMap, fontes e ícones dependem de conexão com a internet e das políticas/limites de seus provedores públicos.
- Favoritos e roteiro são específicos do navegador e dispositivo; não há sincronização entre dispositivos.
- A agenda oficial de eventos e a divisão do roteiro por dias não estão implementadas.

## Execução e publicação

Para desenvolvimento, use uma extensão de servidor estático, como Live Server, ou execute `python -m http.server 8000` na raiz e abra `http://localhost:8000`. Para publicar, envie os arquivos ao repositório e configure o GitHub Pages para servir a pasta que contém `index.html`. Consulte também `README.md`.

## Verificações funcionais de referência

- Pesquisar Jardim Botânico, Ópera de Arame, Parque Tanguá, Museu Oscar Niemeyer e Parque Barigui, com e sem acentos.
- Pesquisar “Pontos turísticos de Curitiba” e conferir as atrações locais.
- Pesquisar categorias e termos como “restaurantes italianos” e nomes de estabelecimentos.
- Verificar sugestões, estado sem resultados, filtros, menu móvel, favoritos e roteiro persistidos.
- Confirmar que limitações das fontes públicas e dados indisponíveis são comunicados sem apresentar estimativas como fatos.
