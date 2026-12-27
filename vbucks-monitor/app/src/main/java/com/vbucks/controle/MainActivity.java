package com.vbucks.controle;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebChromeClient;
import android.webkit.ValueCallback;
import android.net.Uri;
import android.content.Intent;

public class MainActivity extends Activity {
    private WebView web;
    private ValueCallback<Uri[]> seletor;
    private volatile String destino = "";
    static volatile boolean emPrimeiroPlano = false;
    @Override protected void onResume() { super.onResume(); emPrimeiroPlano = true; }
    @Override protected void onPause() { super.onPause(); emPrimeiroPlano = false; }
    // Cofre de senhas: aberto por 5 minutos depois de confirmar o bloqueio de tela; fecha ao sair do app.
    private volatile long cofreAte = 0;
    private volatile boolean desbloqueando = false;
    private boolean cofreAberto() { return System.currentTimeMillis() < cofreAte; }
    private void avisarCofre(boolean ok) {
        if (web != null) runOnUiThread(() -> web.evaluateJavascript("window.cofreResposta&&cofreResposta(" + ok + ")", null));
    }
    @Override protected void onStop() {
        super.onStop();
        if (!desbloqueando && cofreAte != 0) { cofreAte = 0; avisarCofre(false); }
    }

    private boolean escuro() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    /** Ponte JS -> nativo. */
    public class Ponte {
        @JavascriptInterface public boolean ativo() { return Alarms.ativo(MainActivity.this); }
        @JavascriptInterface public void setAtivo(boolean v) {
            Alarms.prefs(MainActivity.this).edit().putBoolean("ativo", v).apply();
            if (v) pedirPermissao();
            Alarms.agendar(MainActivity.this);
        }
        @JavascriptInterface public void salvarStatus(String dia, int pendentes) {
            Alarms.prefs(MainActivity.this).edit().putString("dia", dia).putInt("pend", pendentes).apply();
        }
        /** Resumo do login de hoje (JSON): dia, pend, nomes[], seq. Usado pelos lembretes em segundo plano. */
        @JavascriptInterface public void salvarResumo(String json) {
            Alarms.prefs(MainActivity.this).edit().putString("resumo", json == null ? "{}" : json).apply();
            // todas as contas logaram: o lembrete aberto deixa de fazer sentido
            try { if (new org.json.JSONObject(json).optInt("pend", 1) == 0) Alarms.cancelarLembrete(MainActivity.this); } catch (Exception e) { }
        }
        @JavascriptInterface public boolean lembretes() { return Alarms.lembretes(MainActivity.this); }
        @JavascriptInterface public void setLembretes(boolean v) {
            Alarms.prefs(MainActivity.this).edit().putBoolean("lembretes", v).apply();
            if (v) pedirPermissao();
            Alarms.agendar(MainActivity.this);
        }
        @JavascriptInterface public void testarLembrete(int idx) {
            pedirPermissao();
            Alarms.notificarLembrete(MainActivity.this, Math.max(0, Math.min(6, idx)));
        }
        /** Raika: a chave fica só neste aparelho e nunca volta para a tela. A verificação só começa quando o usuário toca em atualizar. */
        @JavascriptInterface public void raikaSalvarChave(String k) { Alarms.prefs(MainActivity.this).edit().putString("raika_key", k == null ? "" : k.trim()).apply(); }
        @JavascriptInterface public boolean raikaTemChave() { return !Raika.chave(MainActivity.this).isEmpty(); }
        @JavascriptInterface public void raikaRemoverChave() { Alarms.prefs(MainActivity.this).edit().remove("raika_key").apply(); }
        @JavascriptInterface public void raikaIniciar() { Raika.iniciar(MainActivity.this); }
        @JavascriptInterface public String raikaImagem(String cat, String tipo) { return Raika.imagemDataUri(MainActivity.this, cat, tipo); }
        @JavascriptInterface public boolean salvarImagem(String cat, String tipo) { return Raika.salvarGaleria(MainActivity.this, cat, tipo); }
        @JavascriptInterface public void netBuscar(String nome, String url, String modo) { Net.buscar(MainActivity.this, nome, url, modo); }
        @JavascriptInterface public String netEstado(String nome) { return Net.estado(MainActivity.this, nome); }
        @JavascriptInterface public int netTam(String nome) { return Net.tamanho(MainActivity.this, nome); }
        @JavascriptInterface public String netLer(String nome, int de, int len) { return Net.pedaco(MainActivity.this, nome, de, len); }
        @JavascriptInterface public void raikaCancelar() { Raika.cancelarAgora(); }
        @JavascriptInterface public void raikaReabrir() { Raika.reabrir(MainActivity.this); }
        @JavascriptInterface public String raikaEstado() { return Raika.estadoJson(false); }
        @JavascriptInterface public String raikaConsumir() { String j = Raika.estadoJson(true); Raika.reset(); return j; }
        /** Lista de desejos (ids que ainda não tenho) e objetivos das contas, para o aviso da loja em segundo plano. */
        @JavascriptInterface public void salvarDesejos(String json) { Alarms.prefs(MainActivity.this).edit().putString("desejos", json == null ? "{}" : json).apply(); Alarms.agendar(MainActivity.this); }
        @JavascriptInterface public boolean avisoLoja() { return Alarms.avisoLoja(MainActivity.this); }
        @JavascriptInterface public void setAvisoLoja(boolean v) {
            Alarms.prefs(MainActivity.this).edit().putBoolean("avisoLoja", v).apply();
            if (v) pedirPermissao();
            Alarms.agendar(MainActivity.this);
        }
        @JavascriptInterface public void verificarLoja() {
            pedirPermissao();
            new Thread(() -> { try { Alarms.checarLoja(MainActivity.this, true); } catch (Exception e) { Alarms.aviso(MainActivity.this, "Lista de desejos", "Falha ao consultar a loja: " + e.getMessage()); } }).start();
        }
        /** Tela pedida por uma notificação tocada com o app fechado (lida uma vez). */
        @JavascriptInterface public String destinoPendente() { String d = destino; destino = ""; return d == null ? "" : d; }
        @JavascriptInterface public void abrirConfigNotif() {
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Build.VERSION.SDK_INT >= 26 ? android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS : android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    if (Build.VERSION.SDK_INT >= 26) i.putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName());
                    else i.setData(Uri.parse("package:" + getPackageName()));
                    startActivity(i);
                } catch (Exception e) { }
            });
        }
        /** Toque tátil leve (respeita a configuração de vibração do aparelho). */
        @JavascriptInterface public void tocar() {
            runOnUiThread(() -> { try { web.performHapticFeedback(android.view.HapticFeedbackConstants.VIRTUAL_KEY); } catch (Exception e) { } });
        }
        /** Pede o PIN, padrão ou biometria do aparelho antes de mostrar as senhas. */
        @JavascriptInterface public void cofreDesbloquear() {
            runOnUiThread(() -> {
                android.app.KeyguardManager km = (android.app.KeyguardManager) getSystemService(KEYGUARD_SERVICE);
                if (km == null || !km.isDeviceSecure()) { cofreAte = System.currentTimeMillis() + 300000L; avisarCofre(true); return; }
                @SuppressWarnings("deprecation")
                Intent i = km.createConfirmDeviceCredentialIntent("Senhas das contas", "Confirme para ver as senhas salvas");
                if (i == null) { cofreAte = System.currentTimeMillis() + 300000L; avisarCofre(true); return; }
                desbloqueando = true;
                startActivityForResult(i, 88);
            });
        }
        @JavascriptInterface public boolean cofreAbertoAgora() { return cofreAberto(); }
        @JavascriptInterface public boolean cofreProtegido() {
            android.app.KeyguardManager km = (android.app.KeyguardManager) getSystemService(KEYGUARD_SERVICE);
            return km != null && km.isDeviceSecure();
        }
        @JavascriptInterface public void cofreFechar() { cofreAte = 0; }
        @JavascriptInterface public boolean senhaTem(String id) { return Cofre.tem(MainActivity.this, id); }
        @JavascriptInterface public String senhaLer(String id) { return cofreAberto() ? Cofre.ler(MainActivity.this, id) : ""; }
        @JavascriptInterface public boolean senhaSalvar(String id, String senha) { return cofreAberto() && Cofre.salvar(MainActivity.this, id, senha); }
        /** Bloqueia captura de tela e a prévia nos apps recentes enquanto as senhas estão na tela. */
        @JavascriptInterface public void telaSegura(boolean v) {
            runOnUiThread(() -> {
                if (v) getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
                else getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
            });
        }
        /** Copia para a área de transferência; senhas vão marcadas como sensíveis (o Android não mostra a prévia). */
        @JavascriptInterface public void copiar(String texto, boolean sensivel) {
            if (sensivel && !cofreAberto()) return;
            runOnUiThread(() -> {
                try {
                    android.content.ClipboardManager cm = (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                    android.content.ClipData cd = android.content.ClipData.newPlainText(sensivel ? "Senha" : "Texto", texto);
                    if (sensivel) {
                        android.os.PersistableBundle ex = new android.os.PersistableBundle();
                        ex.putBoolean(Build.VERSION.SDK_INT >= 33 ? android.content.ClipDescription.EXTRA_IS_SENSITIVE : "android.content.extra.IS_SENSITIVE", true);
                        cd.getDescription().setExtras(ex);
                    }
                    cm.setPrimaryClip(cd);
                } catch (Exception e) { }
            });
        }
        /** Atualização pelo GitHub Releases. */
        @JavascriptInterface public String versaoApp() { return Atualizador.versaoAtual(MainActivity.this); }
        @JavascriptInterface public void atualizacaoVerificar() { Atualizador.verificar(MainActivity.this); }
        @JavascriptInterface public boolean atualizacaoVerificarSeNecessario() { return Atualizador.verificarSeNecessario(MainActivity.this); }
        @JavascriptInterface public void atualizacaoBaixar() { Atualizador.baixar(MainActivity.this); }
        @JavascriptInterface public void atualizacaoInstalar() { Atualizador.instalar(MainActivity.this); }
        @JavascriptInterface public String atualizacaoEstado() { return Atualizador.estadoJson(); }
        /** Compartilha um texto (backup) pelo menu de compartilhar do Android. */
        @JavascriptInterface public void compartilhar(String titulo, String texto) {
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, titulo).putExtra(Intent.EXTRA_TEXT, texto);
                    startActivity(Intent.createChooser(i, titulo));
                } catch (Exception e) { }
            });
        }
        @JavascriptInterface public String historico() { return Alarms.prefs(MainActivity.this).getString("hist", "[]"); }
        @JavascriptInterface public void limparHistorico() { Alarms.prefs(MainActivity.this).edit().remove("hist").apply(); }
        @JavascriptInterface public String dias() { return Alarms.prefs(MainActivity.this).getString("dias", "{}"); }
        @JavascriptInterface public String tema() { return escuro() ? "dark" : "light"; }
        @JavascriptInterface public void testar() {
            pedirPermissao();
            String t = "Notificação de teste — o alerta está funcionando.";
            Alarms.notificar(MainActivity.this, "Teste · V-Bucks Monitor", t);
            Alarms.registrar(MainActivity.this, t);
        }
        @JavascriptInterface public long proximo() { return Alarms.proxima(MainActivity.this, System.currentTimeMillis()); }
        @JavascriptInterface public void verificarAgora() {
            pedirPermissao();
            new Thread(() -> Alarms.verificar(MainActivity.this, true)).start();
        }
        /** Atualiza a aba Missões sem notificar. */
        @JavascriptInterface public void atualizarMissoes() {
            new Thread(() -> { try { Alarms.consultar(MainActivity.this); } catch (Exception e) { } }).start();
        }
        /** Loja diária (Fortnite-API). A chave opcional fica só neste aparelho. */
        @JavascriptInterface public void carregarLoja() {
            new Thread(() -> Loja.atualizar(MainActivity.this)).start();
        }
        @JavascriptInterface public String loja() { return Alarms.prefs(MainActivity.this).getString("loja", ""); }
        @JavascriptInterface public String lojaErro() { return Alarms.prefs(MainActivity.this).getString("lojaErro", ""); }
        @JavascriptInterface public void setApiKey(String k) {
            Alarms.prefs(MainActivity.this).edit().putString("apikey", k == null ? "" : k.trim()).apply();
        }
        @JavascriptInterface public boolean temApiKey() { return !Alarms.prefs(MainActivity.this).getString("apikey", "").isEmpty(); }
        @JavascriptInterface public boolean permitido() {
            return Build.VERSION.SDK_INT < 33
                    || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        }
    }

    private void pedirPermissao() {
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            runOnUiThread(() -> requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1));
        }
    }

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        boolean dark = escuro();
        int bg = Color.parseColor(dark ? "#060e1b" : "#f0f5fc");
        getWindow().setStatusBarColor(bg);
        getWindow().setNavigationBarColor(bg);
        if (!dark) {
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | (Build.VERSION.SDK_INT >= 26 ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0));
        }
        web = new WebView(this);
        web.setBackgroundColor(bg);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setLoadsImagesAutomatically(true);
        web.addJavascriptInterface(new Ponte(), "Android");
        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (seletor != null) seletor.onReceiveValue(null);
                seletor = cb;
                try { startActivityForResult(p.createIntent(), 77); } catch (Exception e) { seletor = null; return false; }
                return true;
            }
        });
        setContentView(web);
        destino = getIntent() != null && getIntent().getStringExtra("destino") != null ? getIntent().getStringExtra("destino") : "";
        web.loadUrl("file:///android_asset/index.html");
        if (Alarms.ativo(this)) pedirPermissao();
        Alarms.agendar(this);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String d = intent.getStringExtra("destino");
        if (d != null && !d.isEmpty() && web != null) {
            String js = "window.irDestino?irDestino(" + org.json.JSONObject.quote(d) + "):0";
            web.evaluateJavascript(js, null);
        }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == 88) {
            desbloqueando = false;
            boolean ok = res == RESULT_OK;
            if (ok) cofreAte = System.currentTimeMillis() + 300000L;
            avisarCofre(ok);
            return;
        }
        if (req == 77 && seletor != null) { seletor.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data)); seletor = null; }
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.voltar ? window.voltar() : false", v -> {
            if (!"true".equals(v)) finish();
        });
    }
}
