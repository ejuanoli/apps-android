package com.vbucks.controle;

import android.content.Context;
import android.util.JsonReader;
import android.util.JsonToken;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Locale;
import java.util.Map;

/**
 * Consultas à Fortnite-API (catálogo, novidades, notícias, mapa, modos, estatísticas, código de criador).
 * O resultado fica em arquivo no aparelho e a tela lê em pedaços; o catálogo (≈20 MB) é reduzido durante o download.
 */
public class Net {
    static final String HOST = "https://fortnite-api.com/";
    static final String[] CATEGORIAS = {"br", "tracks", "instruments", "cars", "lego", "legoKits", "beans"};
    private static final Map<String, String> estado = new HashMap<>();
    private static final Map<String, String> mem = new HashMap<>();

    static synchronized void set(String nome, String v) { estado.put(nome, v); }

    /** Em caso de falha, mantém os dados já guardados (se houver) em vez de apagá-los. */
    static void falha(Context c, String nome, String msg) {
        File f = arquivo(c, nome);
        set(nome, f.exists() ? "ok:" + f.lastModified() : "erro:" + msg);
    }

    static synchronized String estado(Context c, String nome) {
        String s = estado.get(nome);
        if (s != null) return s;
        File f = arquivo(c, nome);
        return f.exists() ? "ok:" + f.lastModified() : "vazio";
    }

    static File arquivo(Context c, String nome) {
        return new File(c.getFilesDir(), "net_" + nome.replaceAll("[^a-zA-Z0-9_]", "") + ".json");
    }

    static synchronized String conteudo(Context c, String nome) {
        String m = mem.get(nome);
        if (m != null) return m;
        try {
            File f = arquivo(c, nome);
            if (!f.exists()) return "";
            byte[] b = new byte[(int) f.length()];
            FileInputStream in = new FileInputStream(f);
            int off = 0, n;
            while (off < b.length && (n = in.read(b, off, b.length - off)) > 0) off += n;
            in.close();
            String s = new String(b, "UTF-8");
            mem.clear();
            mem.put(nome, s);
            return s;
        } catch (Exception e) { return ""; }
    }

    static int tamanho(Context c, String nome) { return conteudo(c, nome).length(); }

    static String pedaco(Context c, String nome, int de, int len) {
        String s = conteudo(c, nome);
        if (de >= s.length()) return "";
        return s.substring(de, Math.min(s.length(), de + len));
    }

    static synchronized void gravar(Context c, String nome, String json) throws Exception {
        FileOutputStream o = new FileOutputStream(arquivo(c, nome));
        o.write(json.getBytes("UTF-8"));
        o.close();
        mem.remove(nome);
    }

    static HttpURLConnection abrir(Context c, String url) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(15000);
        con.setReadTimeout(60000);
        con.setRequestProperty("User-Agent", "VBucksMonitor/1.0");
        con.setRequestProperty("Accept-Encoding", "gzip");
        String key = Alarms.prefs(c).getString("apikey", "");
        if (!key.isEmpty()) con.setRequestProperty("Authorization", key);
        return con;
    }

    static InputStream corpo(HttpURLConnection con) throws Exception {
        InputStream in = con.getResponseCode() >= 400 ? con.getErrorStream() : con.getInputStream();
        if (in != null && "gzip".equalsIgnoreCase(con.getContentEncoding())) in = new java.util.zip.GZIPInputStream(in);
        return in;
    }

    static String lerTudo(InputStream in, int limite) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] b = new byte[32768];
        int n, total = 0;
        while (in != null && (n = in.read(b)) > 0 && total < limite) { out.write(b, 0, n); total += n; }
        if (in != null) in.close();
        return out.toString("UTF-8");
    }

    /** Dispara a consulta em segundo plano. modo: catalogo | novos | raw. Só aceita endereços da Fortnite-API. */
    static void buscar(final Context c, final String nome, final String url, final String modo) {
        if (!url.startsWith(HOST)) { set(nome, "erro:endereço não permitido"); return; }
        synchronized (Net.class) {
            String s = estado.get(nome);
            if (s != null && s.startsWith("carregando")) return;
            estado.put(nome, "carregando");
        }
        new Thread(() -> {
            try {
                HttpURLConnection con = abrir(c, url);
                int code = con.getResponseCode();
                if (code != 200) {
                    String t = lerTudo(corpo(con), 20000);
                    String msg = "";
                    try { msg = new JSONObject(t).optString("error", ""); } catch (Exception e) { }
                    if ("raw".equals(modo) && code != 401 && code != 403) {
                        gravar(c, nome, "{\"erro\":" + JSONObject.quote(msg.isEmpty() ? "HTTP " + code : msg) + ",\"status\":" + code + "}");
                        set(nome, "ok:" + System.currentTimeMillis());
                    } else {
                        falha(c, nome, (msg.isEmpty() ? "A Fortnite-API respondeu HTTP " + code : msg) + (code == 401 || code == 403 ? " (informe a chave da Fortnite-API)" : ""));
                    }
                    return;
                }
                if ("catalogo".equals(modo)) catalogo(c, nome, corpo(con));
                else if ("novos".equals(modo)) novos(c, nome, corpo(con));
                else {
                    String t = lerTudo(corpo(con), 6000000);
                    JSONObject o = new JSONObject(t);
                    JSONObject d = o.optJSONObject("data");
                    gravar(c, nome, d != null ? d.toString() : (o.optJSONArray("data") != null ? "{\"lista\":" + o.optJSONArray("data").toString() + "}" : "{}"));
                }
                set(nome, "ok:" + System.currentTimeMillis());
            } catch (Exception e) {
                falha(c, nome, e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
            }
        }).start();
    }

    static String cat(String chave, JSONObject it) {
        if ("tracks".equals(chave)) return "musica";
        if ("instruments".equals(chave)) return "instrumento";
        if ("cars".equals(chave)) return "carro";
        if ("lego".equals(chave) || "legoKits".equals(chave)) return "lego";
        if ("beans".equals(chave)) return "feijao";
        JSONObject t = it.optJSONObject("type");
        String v = t != null ? t.optString("value", "") : "";
        switch (v) {
            case "outfit": return "skin";
            case "pickaxe": return "picareta";
            case "backpack": return "mochila";
            case "glider": return "planador";
            case "shoe": return "tenis";
            case "emote": return "gesto";
            case "wrap": return "envelopamento";
            case "contrail": return "rastro";
            case "spray": return "spray";
            case "loadingscreen": return "tela";
            case "toy": return "brinquedo";
            case "pet": case "petcarrier": return "mascote";
            case "emoji": return "emoji";
            case "music": return "musica";
            default: return "outro";
        }
    }

    static String img(JSONObject it) {
        String a = it.optString("albumArt", "");
        if (!a.isEmpty() && !"null".equals(a)) return a;
        JSONObject im = it.optJSONObject("images");
        if (im != null) for (String k : new String[]{"smallIcon", "icon", "small", "large", "featured"}) {
            String v = im.optString(k, "");
            if (!v.isEmpty() && !"null".equals(v)) return v;
        }
        return "";
    }

    /** Campos usados pela tela de Itens (sem preços). */
    static JSONObject compactar(JSONObject it, String chave) throws Exception {
        String id = it.optString("id", "");
        if (id.isEmpty()) return null;
        JSONObject o = new JSONObject();
        o.put("i", id.toLowerCase(Locale.ROOT));
        String nome = it.optString("name", "");
        if (nome.isEmpty()) nome = it.optString("title", "");
        if (nome.isEmpty() || "null".equals(nome)) nome = id;
        o.put("n", nome);
        String artista = it.optString("artist", "");
        if (!artista.isEmpty() && !"null".equals(artista)) o.put("ar", artista);
        o.put("k", cat(chave, it));
        JSONObject t = it.optJSONObject("type");
        if (t != null) o.put("t", t.optString("displayValue", ""));
        JSONObject r = it.optJSONObject("rarity");
        if (r != null) { o.put("r", r.optString("value", "")); o.put("rn", r.optString("displayValue", "")); }
        JSONObject s = it.optJSONObject("set");
        if (s != null) o.put("s", s.optString("value", ""));
        String d = it.optString("description", "");
        if (!d.isEmpty() && !"null".equals(d)) o.put("d", d);
        JSONObject in = it.optJSONObject("introduction");
        if (in != null) o.put("in", in.optString("text", ""));
        String a = it.optString("added", "");
        if (a.length() >= 10) o.put("a", a.substring(0, 10));
        o.put("m", img(it).replace("http://", "https://"));
        return o;
    }

    static Object lerValor(JsonReader r) throws Exception {
        JsonToken t = r.peek();
        if (t == JsonToken.BEGIN_OBJECT) {
            JSONObject o = new JSONObject();
            r.beginObject();
            while (r.hasNext()) o.put(r.nextName(), lerValor(r));
            r.endObject();
            return o;
        }
        if (t == JsonToken.BEGIN_ARRAY) {
            JSONArray a = new JSONArray();
            r.beginArray();
            while (r.hasNext()) a.put(lerValor(r));
            r.endArray();
            return a;
        }
        if (t == JsonToken.STRING) return r.nextString();
        if (t == JsonToken.NUMBER) return r.nextDouble();
        if (t == JsonToken.BOOLEAN) return r.nextBoolean();
        r.nextNull();
        return JSONObject.NULL;
    }

    /** Lê o catálogo em fluxo (cada item é reduzido e descartado) para não carregar 20 MB de JSON na memória. */
    static void catalogo(Context c, String nome, InputStream in) throws Exception {
        JsonReader r = new JsonReader(new InputStreamReader(in, "UTF-8"));
        StringBuilder sb = new StringBuilder(6000000);
        sb.append("{\"hora\":").append(System.currentTimeMillis()).append(",\"itens\":[");
        boolean primeiro = true;
        int total = 0;
        r.beginObject();
        while (r.hasNext()) {
            String k = r.nextName();
            if (!"data".equals(k)) { r.skipValue(); continue; }
            r.beginObject();
            while (r.hasNext()) {
                String chave = r.nextName();
                boolean quer = false;
                for (String c2 : CATEGORIAS) if (c2.equals(chave)) quer = true;
                if (!quer || r.peek() != JsonToken.BEGIN_ARRAY) { r.skipValue(); continue; }
                r.beginArray();
                while (r.hasNext()) {
                    Object v = lerValor(r);
                    if (!(v instanceof JSONObject)) continue;
                    JSONObject o = compactar((JSONObject) v, chave);
                    if (o == null) continue;
                    if (!primeiro) sb.append(',');
                    primeiro = false;
                    sb.append(o.toString());
                    total++;
                }
                r.endArray();
            }
            r.endObject();
        }
        r.close();
        sb.append("]}");
        if (total < 100) throw new Exception("Catálogo veio vazio.");
        gravar(c, nome, sb.toString());
    }

    static void novos(Context c, String nome, InputStream in) throws Exception {
        JSONObject d = new JSONObject(lerTudo(in, 8000000)).optJSONObject("data");
        if (d == null) throw new Exception("Resposta inesperada da API.");
        JSONObject res = new JSONObject();
        res.put("data", d.optString("date", ""));
        res.put("build", d.optString("build", ""));
        JSONArray lista = new JSONArray();
        JSONObject its = d.optJSONObject("items");
        if (its != null) for (String chave : CATEGORIAS) {
            JSONArray a = its.optJSONArray(chave);
            for (int i = 0; a != null && i < a.length(); i++) {
                JSONObject o = compactar(a.getJSONObject(i), chave);
                if (o != null) lista.put(o);
            }
        }
        res.put("itens", lista);
        gravar(c, nome, res.toString());
    }
}
