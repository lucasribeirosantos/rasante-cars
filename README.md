# Rasante

Concessionária fictícia em 3D para portfólio. No ar em https://rasante-cars.vercel.app Three.js, GSAP, Lenis e Vite.

```
npm install
npm run dev      # http://localhost:5199
npm run build    # gera dist/
```

- `src/dados.js`: carros, preços, cores e o cenário de cada um na hero
- `src/carro.js`: carrega o modelo, separa rodas e portas e calcula a física
- `src/mundo.js`: hero, túnel, estrada, prédio e showroom
- `src/mapa.js`: mapa do test drive (cidade, anel, circuito e praça de drift) e colisões
- `src/main.js`: troca de carros, roteiro de câmera do scroll, ficha e test drive
- `src/luz.js`: reflexo calculado por pixel em cada cenário e luz dos faróis no chão
- `src/som.js` e `public/sons/motor.js`: giro, marchas, partida gravada de cada carro (`partida_*.mp3`) e rajadas de estouros do escape (`estouros.mp3`), só no showroom e na pista; as gravações de `public/sons` tocam em laços por faixa de giro (`src/bancos.js`)
- `src/fumaca.js`: vapor do escape e chama dos estouros
- `src/cabine.js`: interiores (`public/cabines`), luz das janelas, relógios e telas

Atalhos: setas e 1 a 7 trocam o carro na hero; WASD ou setas dirigem; C alterna a câmera do motorista na pista; dentro do carro, arraste para olhar e segure W para acelerar; Esc sai.

Textos usam Geist; títulos usam Archivo larga (ambas OFL).

Os modelos em `public/models` têm duas versões: a completa e a `_lod`, usada à distância e no espelho do piso. A sombra de contato de cada carro já vem pronta em `public/sombras`.

As logos em `public/logos` são marcas registradas das montadoras, usadas só para identificar cada carro.

Interiores: seis carros usam o interior de um modelo 3D do próprio carro; os relógios e as telas são redesenhados para funcionar. O painel i-Cockpit do 208 foi modelado do zero para este projeto. Cada cabine tem um campo de distâncias (`public/cabines/*.webp`) que dá a sombra de contato por pixel. A licença é a declarada pelo autor em cada página.

Peugeot 208: o modelo é o de 2021. A frente do 2026 (três garras de LED, grade, faróis e para-choque) foi refeita à mão; traseira, rodas, bancos e teto são os do modelo de 2021.

Sons: nem todo carro tem gravação livre. O 930 usa um 911 Turbo 991 e a partida de um 911 GT2 RS, o Corvette C7 completa a alta rotação com um C6 Z06, os estouros vêm de um Golf R, o 208 usa um Volkswagen up! GTI (também 1.0 turbo de 3 cilindros) e a marcha lenta de um Citroën C3, a M4 CSL usa um M3 G80 (mesmo motor S58) e a F-150 Raptor usa um Ford Taurus SHO.

Os créditos obrigatórios dos modelos (CC BY e CC BY-SA) e dos sons (CC BY 3.0) ficam no rodapé do site. Mantenha-os ao publicar.
