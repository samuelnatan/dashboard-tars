# GSAP: componente separado

Vários estilos de motion usam o GSAP (GreenSock) para animar. O GSAP **não faz parte do código deste repositório** e
não é distribuído aqui: ele tem licença própria ("Standard No Charge", grátis inclusive para uso comercial, com a
restrição de não ser usado em ferramenta que concorra com o construtor visual da dona da biblioteca).

Arquivos esperados em `motion_pacotes/_vendor/`: `gsap.min.js`, `DrawSVGPlugin.min.js`, `MotionPathPlugin.min.js` e
`SplitText.min.js`, da versão 3.14.2 oficial. O instalador (`INSTALAR_PANDORA.bat`) baixa esses arquivos do pacote
`gsap` do npm e confere no fim que estão lá. Sem eles, os estilos de motion não gravam.
