# VivaLocal — Curitiba

Guia turístico estático em HTML, CSS e JavaScript, compatível com GitHub Pages.

## Executar localmente

Abra a pasta no VS Code e inicie um servidor estático, por exemplo com a extensão **Live Server**. Se Python estiver instalado, também é possível executar `python -m http.server 8000` na raiz e abrir `http://localhost:8000`. Não abra `index.html` diretamente como `file://`: o navegador bloqueia o carregamento do catálogo JSON e dos módulos JavaScript.

## Publicar no GitHub Pages

Envie a raiz do projeto para o repositório, depois selecione **Settings → Pages** e publique a branch e a pasta que contêm `index.html`. Os caminhos usados são relativos; não há etapa de build.

## Dados e serviços externos

- As 12 atrações de Curitiba são mantidas em `data/estabelecimentos.json`, com links para as fontes de descrição e imagem.
- Restaurantes, bares, casas noturnas, hospedagens e locais próximos são consultados sob demanda no OpenStreetMap via Overpass. Cada consulta é limitada a 100 registros; quando esse limite é atingido, a interface avisa que a listagem pode estar incompleta. O catálogo da comunidade pode estar incompleto, incorreto ou desatualizado; o guia não apresenta esses dados como confirmação oficial do estabelecimento.
- A busca geográfica usa Nominatim. Distâncias de “Perto de mim” são aproximadas em linha reta; o roteiro solicita ao OSRM uma rota de carro e informa quando o serviço falha.
- Leaflet e os mapas do OpenStreetMap são carregados externamente. É necessária conexão com a internet; não são necessárias chaves de API ou variáveis de ambiente.
- Favoritos e paradas do roteiro são guardados no `localStorage` do navegador. Não há conta, sincronização entre dispositivos, backend ou banco de dados.

Horários, contatos, fotografias, preços e avaliações só aparecem quando estão cadastrados na fonte consultada; campos ausentes são identificados como indisponíveis. Preços de hospedagem variam e devem ser confirmados no canal do estabelecimento. A agenda de eventos ainda não está conectada a uma fonte oficial, portanto o site não inventa eventos futuros. O roteiro atual é uma sequência única de paradas; divisão por dias e roteiros prontos ainda não estão implementados.

Respeite os termos de uso e limites dos serviços públicos do OpenStreetMap. Para uma operação de grande escala, substitua as instâncias públicas por serviços próprios ou por um provedor contratado.
