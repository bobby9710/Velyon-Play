# Narração Velyon Kids (3–4 anos)

A voz Faye (preset sintético Seed Audio, Higgsfield) foi gerada uma única vez em 18/12/2026, em português brasileiro. O lote contém 76 instruções, palavras e mensagens, armazenadas como pequenos clipes MP3 mono de 24 kHz nos arquivos `public/assets/kids-voice-*.json`. O manifesto associa cada frase original ao pacote correto. As frases de uva e elefante foram remontadas com palavras da mesma gravação, sem nova geração.

A reprodução não chama API de voz e não envia dados da criança. Os arquivos são recursos locais do aplicativo, servidos pelo mesmo pacote web; o nome plano é intencional para a compatibilidade com o atualizador Android protocolo 5. Em idades mais avançadas, a narração embutida está disponível somente para frases compartilhadas com a faixa inicial; as demais ainda usam a voz portuguesa local, se disponível.

Para verificar cobertura e formato: `node --test scripts/tests/kids-games.test.mjs`. O workflow opcional de geração Piper permanece uma alternativa de desenvolvimento e não substitui a voz Faye no pacote publicado.
