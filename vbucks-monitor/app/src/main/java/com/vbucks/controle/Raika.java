package com.vbucks.controle;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Cliente do Raika Checker (https://api.raika.gg/docs).
 * Fluxo: POST /v1/checks → abre o auth_url da Epic (o dono da conta autoriza lá; o app nunca vê senha) →
 * consulta GET /v1/checks/{id} até concluir → lê GET /v1/checks/{id}/result e extrai os ids dos cosméticos.
 * Nada roda em segundo plano: a verificação só começa quando o usuário toca em "atualizar" uma conta.
 */
public class Raika {
    static final String BASE = "https://api.raika.gg";
    static final long LIMITE_MS = 10 * 60 * 1000L;
    // Aceita qualquer id no formato prefixo_resto (cid_..., Character_PolkaSkate, Pickaxe_..., Backpack_..., EID_..., Sparks_...),
    // com ou sem prefixo de template (AthenaCharacter:...). Só vira "tenho" se o id existir na loja, então ids extras são inofensivos.
    static final Pattern ID = Pattern.compile(
            "^(?:[A-Za-z]+:)?([A-Za-z0-9]+_[A-Za-z0-9_\\-]+)$",
            Pattern.CASE_INSENSITIVE);

    private static JSONObject estado = novo("inativo", "");
    private static volatile boolean cancelar = false;
    private static boolean rodando = false;

    static JSONObject novo(String fase, String msg) {
        JSONObject o = new JSONObject();
        try { o.put("fase", fase); o.put("msg", msg); } catch (Exception e) { }
        return o;
    }

    static synchronized void set(String fase, String msg) {
        try { estado.put("fase", fase); estado.put("msg", msg); } catch (Exception e) { }
    }

    static synchronized void put(String k, Object v) {
        try { estado.put(k, v); } catch (Exception e) { }
    }

    /** Estado atual para a tela. A lista de ids só vai junto quando a verificação terminou (consumir = true). */
    static synchronized String estadoJson(boolean comIds) {
        try {
            JSONObject c = new JSONObject(estado.toString());
            if (!comIds) c.remove("ids");
            return c.toString();
        } catch (Exception e) { return "{\"fase\":\"inativo\"}"; }
    }

    static synchronized void reset() { estado = novo("inativo", ""); }

    static String chave(Context c) { return Alarms.prefs(c).getString("raika_key", ""); }

    static boolean hostPermitido(String url) {
        try {
            Uri u = Uri.parse(url);
            String h = u.getHost();
            return "https".equals(u.getScheme()) && h != null
                    && (h.equals("epicgames.com") || h.endsWith(".epicgames.com") || h.equals("raika.gg") || h.endsWith(".raika.gg"));
        } catch (Exception e) { return false; }
    }

    static void abrir(final Activity act, final String url) {
        act.runOnUiThread(() -> {
            try { act.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception e) { }
        });
    }

    static void reabrir(Activity act) {
        String url;
        synchronized (Raika.class) { url = estado.optString("auth_url", ""); }
        if (!url.isEmpty() && hostPermitido(url)) abrir(act, url);
    }

    static void cancelarAgora() { cancelar = true; }

    /** Lê a resposta (JSON) e devolve também o código HTTP em codigo[0]. */
    static JSONObject http(String metodo, String caminho, String corpo, String chave, int[] codigo) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(BASE + caminho).openConnection();
        con.setRequestMethod(metodo);
        con.setConnectTimeout(15000);
        con.setReadTimeout(30000);
        con.setRequestProperty("X-API-Key", chave);
        con.setRequestProperty("Accept", "application/json");
        con.setRequestProperty("User-Agent", "VBucksMonitor/1.0");
        if (corpo != null) {
            con.setDoOutput(true);
            con.setRequestProperty("Content-Type", "application/json");
            OutputStream os = con.getOutputStream();
            os.write(corpo.getBytes("UTF-8"));
            os.close();
        }
        int code = con.getResponseCode();
        codigo[0] = code;
        InputStream in = code >= 400 ? con.getErrorStream() : con.getInputStream();
        String txt = "";
        if (in != null) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] b = new byte[16384];
            int n, total = 0;
            while ((n = in.read(b)) > 0 && total < 12000000) { out.write(b, 0, n); total += n; }
            in.close();
            txt = out.toString("UTF-8");
        }
        try { return txt.trim().isEmpty() ? new JSONObject() : new JSONObject(txt); }
        catch (Exception e) { JSONObject o = new JSONObject(); o.put("detail", txt.length() > 160 ? txt.substring(0, 160) : txt); return o; }
    }

    static String mensagemErro(int code, JSONObject r) {
        if (code == 401 || code == 403) return "O Raika recusou a chave. Confira se ela está correta.";
        if (code == 429) return "Limite de verificações do Raika atingido. Tente de novo mais tarde.";
        String d = r.optString("detail", "");
        if (d.isEmpty() && r.optJSONObject("error") != null) d = r.optJSONObject("error").optString("message", "");
        return "O Raika respondeu com erro " + code + (d.isEmpty() ? "." : ": " + d);
    }

    /** Junta todo texto que parece um id de cosmético (cid_..., pickaxe_id_..., athenacharacter:cid_...), em qualquer posição do JSON. */
    static void coletar(Object o, Set<String> out, int prof) {
        if (o == null || prof > 14) return;
        if (o instanceof JSONObject) {
            JSONObject j = (JSONObject) o;
            for (Iterator<String> it = j.keys(); it.hasNext(); ) {
                String k = it.next();
                Matcher m = ID.matcher(k.trim());
                if (m.matches()) out.add(m.group(1).toLowerCase(Locale.ROOT));
                coletar(j.opt(k), out, prof + 1);
            }
        } else if (o instanceof JSONArray) {
            JSONArray a = (JSONArray) o;
            for (int i = 0; i < a.length(); i++) coletar(a.opt(i), out, prof + 1);
        } else if (o instanceof String) {
            Matcher m = ID.matcher(((String) o).trim());
            if (m.matches()) out.add(m.group(1).toLowerCase(Locale.ROOT));
        }
    }

    static String nomeEpic(JSONObject data) {
        JSONObject acc = data == null ? null : data.optJSONObject("account");
        if (acc == null) return "";
        for (String k : new String[]{"display_name", "displayName", "name", "username", "epic_name"}) {
            String v = acc.optString(k, "");
            if (!v.isEmpty() && !"null".equals(v)) return v;
        }
        return "";
    }

    static void cancelarRemoto(String chave, String id) {
        try { http("POST", "/v1/checks/" + id + "/cancel", "{}", chave, new int[1]); } catch (Exception e) { }
    }

    static String texto(JSONObject o, String... ks) {
        if (o == null) return "";
        for (String k : ks) { String v = o.optString(k, ""); if (!v.isEmpty() && !"null".equals(v)) return v; }
        return "";
    }

    /** Resumo da conta Epic sem e-mail nem identificadores (mesmo recorte do site). */
    static JSONObject resumo(JSONObject data) throws Exception {
        JSONObject r = new JSONObject();
        for (String k : new String[]{"stw", "ranks", "vbucks"}) if (data.optJSONObject(k) != null) r.put(k, data.optJSONObject(k));
        JSONObject acc = data.optJSONObject("account");
        if (acc != null) {
            JSONObject meta = acc.optJSONObject("metadata");
            JSONObject c = new JSONObject();
            c.put("nomeEpic", nomeEpic(data));
            c.put("emailVerificado", meta != null && meta.optBoolean("emailVerified"));
            c.put("doisFatores", meta != null && meta.optBoolean("tfaEnabled"));
            c.put("pais", meta != null ? meta.optString("country", "") : "");
            c.put("idioma", meta != null ? meta.optString("preferredLanguage", "") : "");
            c.put("registro", acc.optString("registration_date", ""));
            c.put("ultimoLogin", meta != null ? meta.optString("lastLogin", "") : "");
            c.put("trocasDeNome", meta != null ? meta.optInt("numberOfDisplayNameChanges", 0) : 0);
            c.put("controleParental", acc.optBoolean("parental_control"));
            r.put("conta", c);
        }
        JSONObject con = data.optJSONObject("connections");
        if (con != null && con.optJSONObject("linked") != null) {
            JSONObject l = con.optJSONObject("linked"), o = new JSONObject();
            for (Iterator<String> it = l.keys(); it.hasNext(); ) {
                String k = it.next(); JSONObject v = l.optJSONObject(k);
                if (v != null) o.put(k, v.optString("externalDisplayName", ""));
            }
            r.put("conexoes", o);
        }
        JSONObject bans = data.optJSONObject("bans");
        if (bans != null) {
            JSONObject b = new JSONObject();
            JSONObject q = bans.optJSONObject("ban_count");
            int tot = 0;
            if (q != null) for (Iterator<String> it = q.keys(); it.hasNext(); ) tot += q.optInt(it.next(), 0);
            b.put("total", tot);
            b.put("motivos", bans.optJSONArray("banReasons") != null ? bans.optJSONArray("banReasons") : new JSONArray());
            r.put("banimentos", b);
        }
        JSONObject lk = data.optJSONObject("locker");
        JSONObject niv = lk != null ? lk.optJSONObject("season_levels") : null;
        if (niv != null) {
            int max = -1; JSONObject ult = null;
            for (Iterator<String> it = niv.keys(); it.hasNext(); ) {
                String k = it.next();
                try { int n = Integer.parseInt(k); if (n > max && niv.optJSONObject(k) != null) { max = n; ult = niv.optJSONObject(k); } } catch (Exception e) { }
            }
            if (ult != null) {
                JSONObject t = new JSONObject();
                t.put("numero", max); t.put("nivel", ult.optInt("level", 0)); t.put("passe", ult.optInt("battle_pass_level", 0));
                t.put("passeComprado", ult.optBoolean("battle_pass_owned")); t.put("vitorias", ult.optInt("wins", 0));
                r.put("temporada", t);
            }
        }
        return r;
    }

    /** Ids do locker no formato exato do Raika (data.locker.items.*). vtid_ vira a skin base pela URL da imagem. */
    static Set<String> idsLocker(JSONObject data) {
        Set<String> out = new LinkedHashSet<>();
        JSONObject lk = data.optJSONObject("locker");
        JSONObject itens = lk != null ? lk.optJSONObject("items") : null;
        if (itens == null) return out;
        Pattern base = Pattern.compile("/br/([^/]+)/variants/");
        for (String lista : new String[]{"all_items", "outfit", "emote", "pickaxe", "backpack", "glider", "wrap", "spray", "shoes"}) {
            JSONArray a = itens.optJSONArray(lista);
            for (int i = 0; a != null && i < a.length(); i++) {
                JSONObject it = a.optJSONObject(i);
                if (it == null) continue;
                String id = it.optString("id", "").toLowerCase(Locale.ROOT);
                if (id.isEmpty()) continue;
                if (!id.startsWith("vtid_")) { out.add(id); continue; }
                Matcher m = base.matcher(it.optString("image", ""));
                if (m.find()) out.add(m.group(1).toLowerCase(Locale.ROOT));
            }
        }
        return out;
    }

    /** Baixa as imagens geradas pelo Raika (precisam da chave) e guarda no aparelho. */
    static JSONArray baixarImagens(Context c, JSONObject imgs, String chave) {
        JSONArray lista = new JSONArray();
        java.io.File dir = c.getFilesDir();
        java.io.File[] velhos = dir.listFiles();
        if (velhos != null) for (java.io.File f : velhos) if (f.getName().startsWith("raika_img_")) f.delete();
        if (imgs == null) return lista;
        for (Iterator<String> it = imgs.keys(); it.hasNext(); ) {
            String cat = it.next();
            String url = imgs.optString(cat, "");
            String nome = cat.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "");
            if (nome.isEmpty() || !url.startsWith("https://") || !hostPermitido(url)) continue;
            try {
                HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
                con.setConnectTimeout(15000);
                con.setReadTimeout(90000);
                if (Uri.parse(url).getHost().endsWith("raika.gg")) con.setRequestProperty("X-API-Key", chave);
                con.setRequestProperty("User-Agent", "VBucksMonitor/1.0");
                if (con.getResponseCode() != 200) continue;
                String tipo = con.getContentType() == null ? "" : con.getContentType();
                InputStream in = con.getInputStream();
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] b = new byte[16384];
                int n, total = 0;
                while ((n = in.read(b)) > 0 && total < 8000000) { out.write(b, 0, n); total += n; }
                in.close();
                if (total >= 8000000 || total < 100) continue;
                java.io.FileOutputStream fo = new java.io.FileOutputStream(new java.io.File(dir, "raika_img_" + nome));
                fo.write(out.toByteArray());
                fo.close();
                JSONObject o = new JSONObject();
                o.put("categoria", nome);
                o.put("tipo", tipo.contains("png") ? "image/png" : "image/jpeg");
                lista.put(o);
            } catch (Exception e) { }
        }
        return lista;
    }

    /** Data URI de uma imagem guardada (para a tela de Perfil). */
    static String imagemDataUri(Context c, String cat, String tipo) {
        try {
            String nome = cat.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "");
            java.io.File f = new java.io.File(c.getFilesDir(), "raika_img_" + nome);
            if (!f.exists()) return "";
            byte[] b = new byte[(int) f.length()];
            java.io.FileInputStream fi = new java.io.FileInputStream(f);
            int off = 0, n;
            while (off < b.length && (n = fi.read(b, off, b.length - off)) > 0) off += n;
            fi.close();
            return "data:" + ("image/png".equals(tipo) ? "image/png" : "image/jpeg") + ";base64," + android.util.Base64.encodeToString(b, android.util.Base64.NO_WRAP);
        } catch (Exception e) { return ""; }
    }

    /** Copia a imagem do armário para a galeria (Pictures/V-Bucks Monitor). */
    static boolean salvarGaleria(Context c, String cat, String tipo) {
        try {
            String nome = cat.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "");
            java.io.File f = new java.io.File(c.getFilesDir(), "raika_img_" + nome);
            if (!f.exists()) return false;
            boolean png = "image/png".equals(tipo);
            String arq = "vbucks_" + nome + "_" + System.currentTimeMillis() + (png ? ".png" : ".jpg");
            java.io.OutputStream os;
            if (android.os.Build.VERSION.SDK_INT >= 29) {
                android.content.ContentValues v = new android.content.ContentValues();
                v.put(android.provider.MediaStore.Images.Media.DISPLAY_NAME, arq);
                v.put(android.provider.MediaStore.Images.Media.MIME_TYPE, png ? "image/png" : "image/jpeg");
                v.put(android.provider.MediaStore.Images.Media.RELATIVE_PATH, "Pictures/V-Bucks Monitor");
                Uri u = c.getContentResolver().insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                if (u == null) return false;
                os = c.getContentResolver().openOutputStream(u);
            } else {
                java.io.File dir = c.getExternalFilesDir(android.os.Environment.DIRECTORY_PICTURES);
                if (dir == null) return false;
                os = new java.io.FileOutputStream(new java.io.File(dir, arq));
            }
            java.io.FileInputStream in = new java.io.FileInputStream(f);
            byte[] b = new byte[16384];
            int n;
            while ((n = in.read(b)) > 0) os.write(b, 0, n);
            in.close();
            os.close();
            return true;
        } catch (Exception e) { return false; }
    }

    /** Traz o app para a frente (depois de aprovar na Epic). O Android pode impedir quando o app está em segundo plano: por isso há também a notificação. */
    static void voltarAoApp(Activity act) {
        try {
            Intent i = new Intent(act, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            act.startActivity(i);
        } catch (Exception e) { }
    }

    static void avisarRetorno(Activity act, String titulo, String texto) {
        if (MainActivity.emPrimeiroPlano) return;
        Alarms.notificarConta(act, titulo, texto);
    }

    /** Começa a verificação da conta Epic. Só é chamada quando o usuário toca em atualizar. */
    static void iniciar(final Activity act) {
        synchronized (Raika.class) {
            if (rodando) return;
            rodando = true;
            cancelar = false;
            estado = novo("criando", "Criando a verificação...");
        }
        new Thread(() -> {
            String id = "";
            String k = chave(act);
            try {
                if (k.isEmpty()) { set("erro", "Salve a chave do Raika primeiro."); return; }
                int[] code = new int[1];
                String corpo = "{\"sections\":[\"account\",\"locker\",\"ranks\",\"stw\",\"vbucks\",\"connections\",\"bans\"],"
                        + "\"images\":{\"categories\":[\"outfit\",\"mythic\"],\"style\":11,\"format\":\"jpeg\",\"ratio\":\"1:1\"}}";
                JSONObject r = http("POST", "/v1/checks", corpo, k, code);
                if (code[0] == 422 || code[0] == 400) {
                    // se o Raika recusar imagens/seções extras, tenta o pedido mínimo
                    r = http("POST", "/v1/checks", "{\"sections\":[\"account\",\"locker\"]}", k, code);
                }
                if (code[0] != 200 && code[0] != 201 && code[0] != 202) { set("erro", mensagemErro(code[0], r)); return; }
                id = r.optString("id", "");
                String auth = r.optString("auth_url", "");
                if (id.isEmpty() || auth.isEmpty()) { set("erro", "Resposta inesperada do Raika ao criar a verificação."); return; }
                put("id", id);
                if (!hostPermitido(auth)) { cancelarRemoto(k, id); set("erro", "O Raika devolveu um endereço de autorização inesperado."); return; }
                put("auth_url", auth);
                set("aguardando_auth", "Entre na sua conta Epic na página que abriu e autorize o acesso.");
                abrir(act, auth);

                long limite = System.currentTimeMillis() + LIMITE_MS;
                String st = "";
                boolean voltou = false;
                while (System.currentTimeMillis() < limite) {
                    if (cancelar) { cancelarRemoto(k, id); set("cancelado", "Verificação cancelada."); return; }
                    Thread.sleep(3000);
                    r = http("GET", "/v1/checks/" + id, null, k, code);
                    if (code[0] != 200) { set("erro", mensagemErro(code[0], r)); return; }
                    st = r.optString("status", "");
                    if ("completed".equals(st)) break;
                    if ("failed".equals(st)) { String e = r.optString("error", ""); set("erro", "A verificação falhou" + (e.isEmpty() || "null".equals(e) ? "." : ": " + e)); return; }
                    if ("expired".equals(st)) { set("erro", "O tempo para autorizar expirou. Tente de novo."); return; }
                    if ("cancelled".equals(st)) { set("cancelado", "Verificação cancelada."); return; }
                    if ("queued".equals(st) || "running".equals(st) || "rendering".equals(st)) {
                        set("processando", "Lendo a conta e gerando as imagens...");
                        if (!voltou) { voltou = true; voltarAoApp(act); avisarRetorno(act, "Autorização recebida", "Toque para voltar ao V-Bucks Monitor."); }
                    }
                }
                if (!"completed".equals(st)) { cancelarRemoto(k, id); set("erro", "O tempo para autorizar expirou. Tente de novo."); return; }

                set("processando", "Lendo a conta e gerando as imagens...");
                if (!voltou) { voltarAoApp(act); }
                r = http("GET", "/v1/checks/" + id + "/result", null, k, code);
                if (code[0] != 200) { set("erro", mensagemErro(code[0], r)); return; }
                JSONObject data = r.optJSONObject("data");
                if (data == null) { set("erro", "O Raika não devolveu dados da conta."); return; }
                Set<String> ids = idsLocker(data);
                if (ids.isEmpty()) {
                    Object locker = data.opt("locker");
                    coletar(locker != null ? locker : data, ids, 0);
                }
                if (ids.isEmpty()) {
                    JSONArray n = data.names();
                    String chaves = n == null ? "" : n.toString();
                    set("erro", "Não reconheci o formato do locker. Campos recebidos: " + (chaves.length() > 220 ? chaves.substring(0, 220) : chaves));
                    return;
                }
                JSONArray arr = new JSONArray();
                for (String s : ids) arr.put(s);
                put("ids", arr);
                put("epic", nomeEpic(data));
                put("resumo", resumo(data));
                set("processando", "Baixando as imagens da conta...");
                put("imagens", baixarImagens(act, r.optJSONObject("images"), k));
                set("ok", ids.size() + " itens encontrados.");
                voltarAoApp(act);
                avisarRetorno(act, "Conta Epic atualizada", ids.size() + " itens encontrados. Toque para ver.");
            } catch (Exception e) {
                set("erro", "Falha de rede: " + (e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage()));
            } finally {
                synchronized (Raika.class) { rodando = false; }
            }
        }).start();
    }
}
