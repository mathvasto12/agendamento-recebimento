# Teste de navegador (Playwright/Python). Requer o servidor rodando em :3300 com "npm run demo" aplicado.
import json, urllib.request, sys
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3300"
OUT = "/tmp/ui"
errors = []

def post(path, body):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req) as r: return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read())

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    # ---------- celular ----------
    m = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = m.new_page()
    pg.on("pageerror", lambda e: errors.append("mobile: " + str(e)))
    pg.goto(BASE + "/agendar"); pg.wait_for_selector("#f1")
    pg.screenshot(path=f"{OUT}/m1_vazio.png")
    pg.click("#next1"); pg.wait_for_selector(".err-msg")
    assert pg.locator(".err-msg").count() >= 5, "erros de validação no navegador"
    pg.screenshot(path=f"{OUT}/m1_erros.png")
    pg.fill("[name=driver_name]", "Roberto Almeida Teste")
    pg.fill("[name=driver_phone]", "11987654321")
    pg.fill("[name=carrier]", "Transportes Rota Sul (fictícia)")
    pg.fill("[name=supplier]", "Bebidas Serra Azul (fictícia)")
    pg.fill("[name=plate]", "rio2a18")
    pg.fill("[name=invoices]", "778899, 778900")
    pg.fill("[name=volume_qty]", "18")
    pg.select_option("[name=volume_unit]", "Paletes")
    assert pg.input_value("[name=driver_phone]") == "(11) 98765-4321", "máscara de telefone"
    pg.screenshot(path=f"{OUT}/m1_preenchido.png", full_page=True)
    pg.click("#next1"); pg.wait_for_selector(".day")
    # escolhe o 2º dia com vagas
    days = pg.locator(".day:not([disabled])")
    days.nth(1).click(); pg.wait_for_selector(".dockbtn")
    pg.screenshot(path=f"{OUT}/m2_horarios.png")
    first = pg.locator(".dockbtn").first
    start, dock = first.get_attribute("data-start"), first.get_attribute("data-dock")
    date = pg.locator(".day.sel").get_attribute("data-date")
    first.click(); pg.click("#next2"); pg.wait_for_selector("#confirm")
    pg.screenshot(path=f"{OUT}/m3_revisao.png", full_page=True)

    # Outra pessoa reserva a MESMA vaga enquanto o usuário revisa
    st, _ = post("/api/public/bookings", {"driver_name": "Outro Motorista", "driver_phone": "11911112222", "carrier": "Concorrente Demo", "plate": "XYZ1A23",
                                          "invoices": "1", "volume_qty": 1, "volume_unit": "Caixas", "date": date, "start": int(start), "dock_number": int(dock)})
    assert st == 201
    pg.click("#confirm")
    pg.wait_for_selector(".alert-warn[role=alert]")
    msg = pg.locator(".alert-warn[role=alert]").inner_text()
    assert "acabou de ser preenchida" in msg, msg
    pg.screenshot(path=f"{OUT}/m4_conflito.png")
    taken = pg.locator(f'.dockbtn[data-start="{start}"][data-dock="{dock}"]').count()
    assert taken == 0, "vaga tomada não aparece mais"
    # dados preservados
    pg.click("#back2"); pg.wait_for_selector("#f1")
    assert pg.input_value("[name=driver_name]") == "Roberto Almeida Teste" and pg.input_value("[name=invoices]") == "778899, 778900", "dados preservados"
    pg.click("#next1"); pg.wait_for_selector(".dockbtn")
    pg.locator(".dockbtn").nth(2).click(); pg.click("#next2"); pg.wait_for_selector("#confirm")
    pg.click("#confirm"); pg.wait_for_selector(".proto")
    protocol = pg.locator(".proto").inner_text().strip()
    pg.screenshot(path=f"{OUT}/m5_comprovante.png", full_page=True)
    with pg.expect_download() as dl:
        pg.click("#dl")
    dl.value.save_as(f"{OUT}/comprovante.png")
    link = pg.locator("a.btn-lg").get_attribute("href")
    pg.goto(link); pg.wait_for_selector(".proto")
    assert pg.locator(".proto").inner_text().strip() == protocol
    pg.screenshot(path=f"{OUT}/m6_consulta.png", full_page=True)
    print("PROTOCOLO", protocol)

    # ---------- painel (desktop) ----------
    d = b.new_context(viewport={"width": 1600, "height": 950}, accept_downloads=True)
    pp = d.new_page()
    pp.on("pageerror", lambda e: errors.append("painel: " + str(e)))
    pp.goto(BASE + "/painel"); pp.wait_for_selector("#lf")
    pp.fill("[name=username]", "operador"); pp.fill("[name=password]", "operador123"); pp.click("#lf button")
    pp.wait_for_selector("table.grid")
    pp.screenshot(path=f"{OUT}/p1_grade_hoje.png")
    # localizar a entrega pelo protocolo
    ((pp.click("#ftoggle") if pp.locator("#fpanel.collapsed").count() else None), pp.fill("#f_protocol", protocol)); pp.wait_for_timeout(900)
    pp.click('[data-view="lista"]'); pp.wait_for_selector("#lf_from")
    pp.fill("#lf_from", "2026-11-01"); pp.dispatch_event("#lf_from", "change"); pp.wait_for_timeout(700)
    ((pp.click("#ftoggle") if pp.locator("#fpanel.collapsed").count() else None), pp.fill("#f_protocol", protocol)); pp.wait_for_timeout(900)
    pp.wait_for_selector("tr[data-bid]", timeout=20000); pp.wait_for_timeout(300)
    rows = pp.locator("table.list tbody tr")
    assert rows.count() == 1, f"lista filtrada: {rows.count()}"
    pp.screenshot(path=f"{OUT}/p2_lista_filtrada.png")
    rows.first.click(); pp.wait_for_selector(".drawer [data-st]")
    pp.screenshot(path=f"{OUT}/p3_detalhe.png")
    for label, st in [("Registrar chegada", "Chegou ao CD"), ("Iniciar recebimento", "Em recebimento")]:
        pp.click(f".drawer button:has-text('{label}')")
        pp.wait_for_function(f"document.querySelector('.drawer .dh .badge').textContent === '{st}'", timeout=5000)
    pp.click("#b_confirm"); pp.wait_for_selector("#cfok")
    pp.fill("[name=received_by]", "Paula Conferente"); pp.click("#cfok")
    pp.wait_for_function("document.querySelector('.drawer .dh .badge').textContent === 'Concluído'", timeout=5000)
    assert "Concluído" in pp.locator(".drawer .dh .badge").inner_text()
    pp.screenshot(path=f"{OUT}/p4_concluido.png")
    pp.keyboard.press("Escape")
    # visão diária da data agendada, semana, CSV
    pp.click("#fclear"); pp.wait_for_timeout(500)
    pp.click('[data-view="dia"]'); pp.wait_for_selector("#pick")
    pp.fill("#pick", date); pp.dispatch_event("#pick", "change"); pp.wait_for_selector("table.grid")
    pp.wait_for_timeout(600)
    pp.screenshot(path=f"{OUT}/p5_grade_dia.png")
    pp.click('[data-view="semana"]'); pp.wait_for_selector(".wkc", timeout=20000)
    pp.screenshot(path=f"{OUT}/p6_semana.png")
    with pp.expect_download() as dl2:
        pp.click("#csv")
    dl2.value.save_as(f"{OUT}/export.csv")
    # admin: bloqueio com afetados + link/QR
    pp.click("#logout"); pp.wait_for_selector("#lf")
    pp.fill("[name=username]", "admin"); pp.fill("[name=password]", "admin12345"); pp.click("#lf button"); pp.wait_for_selector("table.grid")
    pp.click("#plink"); pp.wait_for_selector("#purl"); pp.wait_for_timeout(500)
    pp.screenshot(path=f"{OUT}/p7_link_qr.png")
    pp.keyboard.press("Escape")
    pp.click("nav button[data-tab=docas]"); pp.wait_for_selector("#bf")
    pp.select_option("#bf [name=kind]", "manutencao"); pp.select_option("#bf [name=dock_number]", dock)
    pp.fill("#bf [name=start_date]", date); pp.fill("#bf [name=reason]", "Manutenção da niveladora (teste)")
    pp.click("#bf button.btn-pri"); pp.wait_for_selector("#force")
    pp.screenshot(path=f"{OUT}/p8_bloqueio_afetados.png")
    pp.click("#force"); pp.wait_for_timeout(800)
    pp.screenshot(path=f"{OUT}/p9_docas_bloqueios.png")
    pp.click("nav button[data-tab=config]"); pp.wait_for_selector("#cf")
    pp.screenshot(path=f"{OUT}/p10_config.png", full_page=True)
    b.close()

print("ERROS JS:", errors or "nenhum")
print("OK")
