# Velyon Play para Smart TV

O workflow **Smart TV packages** compila a interface, gera um IPK para LG webOS e prepara um projeto ZIP para Samsung Tizen. A execução manual publica os pacotes em uma pré-release privada.

- **LG webOS**. Use o Developer Mode e o CLI da LG para instalar a prévia.
- **Samsung Tizen**. Abra o projeto no Tizen Studio com a extensão Samsung TV. Empacote e assine o WGT com o certificado para o aparelho de teste.

A compilação usa caminhos relativos e tem como alvo Chromium 69. Em aparelhos reais, valide abertura pelo menu, navegação com setas e Voltar, reprodução HLS e MP4, troca de fonte, legendas e retomada.
