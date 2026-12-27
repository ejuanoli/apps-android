# Ponto Alarme

App Android (Expo SDK 57) que lembra de bater o ponto com **notificação e alarme**, inclusive no modo silencioso.

- Horários padrão: segunda a quinta 08:12 → 17:45; sexta 08:12 → 17:00; sábado e domingo desligados. Tudo editável na aba Horários.
- **Refeição**: cada dia pode ter saída e retorno de refeição (quatro alarmes no dia), ligados em Horários › Intervalo de refeição.
- O alarme toca na hora exata e insiste (a cada 5 min, até 6 vezes) até você tocar em **Já bati o ponto**. "Adiar" e "Hoje não" também existem.
- O app **não bate o ponto por você**: só lembra. "Já bati o ponto" apenas para o alarme e registra no histórico.

## Como o alarme funciona (modules/ponto-alarm, Kotlin)

- `AlarmManager.setAlarmClock`: exato, acorda o celular e não é adiado pelo Doze.
- `AlarmService` (serviço em primeiro plano) toca o som pela saída de ALARME (`USAGE_ALARM`), que o modo silencioso/vibrar não cala; vibra junto e sobe o volume do alarme até o mínimo escolhido (devolve no fim).
- Notificação com tela cheia sobre o bloqueio (`showWhenLocked` pelo plugin `plugins/with-lockscreen.js`) e botões Já bati / Adiar.
- Tudo roda sem o JavaScript. Depois de reiniciar o celular ou mudar hora/fuso, o alarme se reagenda sozinho.
- O app entrega ao nativo os horários dos próximos 60 dias; abrir o app renova essa janela.

Limites: o Não perturbe em "silêncio total" bloqueia alarmes; fabricantes como Xiaomi podem exigir "início automático" e bateria "sem restrições" (a aba Ajustes mostra o que falta e o botão "Testar o alarme agora").

## Desenvolvimento

```bash
npm install && npx tsc --noEmit && npx expo lint
EXPO_PUBLIC_DEMO=1 npx expo start --web   # prévia no navegador (o alarme é simulado)
```

## Publicar

```powershell
.\publicar.ps1            # gera dist\Ponto-Alarme-<versão>.apk
.\publicar.ps1 -Release   # e cria a release ponto-v<versão> no GitHub (precisa do gh)
```

- Em **Ajustes › Atualização do app** o próprio app consulta as releases com tag `ponto-v<versão>` deste repositório, baixa o APK e abre o instalador do Android. O Android só instala se o APK for assinado com a mesma chave do app instalado, então compile sempre com a mesma chave.
- A chave de assinatura fica **fora do Git**, em `%USERPROFILE%\.ponto-alarme\keystore.properties` (aponta para o `upload.jks` da mesma pasta). Faça uma cópia dessa pasta em lugar seguro: sem ela não dá para atualizar o app já instalado.
- Política de privacidade: [store/politica-de-privacidade.md](store/politica-de-privacidade.md).
