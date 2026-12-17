# Teste de navegador da confirmação/ocorrências. Requer servidor em :3300 com "npm run demo" e uma imagem em /tmp/ui3/avaria.jpg.
import json, urllib.request
from playwright.sync_api import sync_playwright
BASE="http://localhost:3300"; OUT="/tmp/ui3"; errors=[]
def post(path, body):
    req=urllib.request.Request(BASE+path,data=json.dumps(body).encode(),headers={"Content-Type":"application/json"},method="POST")
    with urllib.request.urlopen(req) as r: return json.loads(r.read())
days=json.loads(urllib.request.urlopen(BASE+"/api/public/days").read())["days"]
day=[d for d in days if d["free"]>0][1]["date"]
av=json.loads(urllib.request.urlopen(BASE+"/api/public/availability?date="+day).read())["slots"][0]
rc=post("/api/public/bookings",{"driver_name":"Marcos Teste Silva","driver_phone":"11977776666","supplier":"Alimentos Bom Grão (fictícia)","plate":"QWE1R23","invoices":"556677","volume_qty":20,"volume_unit":"Paletes","date":day,"start":av["start"],"dock_number":av["docks"][0]["number"]})["receipt"]
proto=rc["protocol"]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    # conferente no celular
    m=b.new_context(viewport={"width":390,"height":844},device_scale_factor=2,is_mobile=True,has_touch=True)
    pg=m.new_page(); pg.on("pageerror",lambda e: errors.append(str(e)))
    pg.goto(BASE+"/painel"); pg.fill("[name=username]","operador"); pg.fill("[name=password]","operador123"); pg.click("#lf button")
    pg.wait_for_selector("#f_protocol", state="attached"); pg.click('[data-view="lista"]'); pg.wait_for_selector("#lf_from")
    ((pg.click("#ftoggle") if pg.locator("#fpanel.collapsed").count() else None), pg.fill("#f_protocol",proto)); pg.wait_for_selector(f"tr[data-bid]"); pg.wait_for_timeout(600)
    pg.locator("tr[data-bid]").first.click(); pg.wait_for_selector("#b_confirm")
    pg.click(".drawer button:has-text('Registrar chegada')"); pg.wait_for_function("document.querySelector('.drawer .dh .badge').textContent==='Chegou ao CD'")
    pg.click("#b_confirm"); pg.wait_for_selector("#cfok")
    pg.click("#cfok"); pg.wait_for_selector(".err-msg")
    assert any("nome" in t.lower() for t in pg.locator(".err-msg").all_inner_texts())
    pg.screenshot(path=f"{OUT}/c1_nome_obrigatorio.png",full_page=True)
    pg.click("[data-now=receiving_start_at]")
    pg.click("[data-occ='1']"); pg.wait_for_selector(".tchip")
    pg.click(".tchip:has-text('Avaria')")
    pg.fill("[data-desc]","Duas caixas amassadas na base do palete 3; produto sem vazamento.")
    pg.set_input_files("[data-cam]","/tmp/ui3/avaria.jpg"); pg.wait_for_selector(".thumb img")
    pg.set_input_files("[data-gal]",["/tmp/ui3/avaria.jpg","/tmp/ui3/avaria.jpg"]); pg.wait_for_function("document.querySelectorAll('.thumb img').length===3")
    pg.click("#addocc"); pg.locator(".occ-ed").nth(1).locator(".tchip:has-text('falta')").click()
    pg.locator(".occ-ed").nth(1).locator("[data-desc]").fill("NF 556677 com 20 paletes, recebidos 19.")
    pg.fill("[name=received_by]","Juliana Conferente")
    pg.screenshot(path=f"{OUT}/c2_confirmacao.png",full_page=True)
    pg.click("#cfok"); pg.wait_for_function("document.querySelector('.drawer .dh .badge').textContent==='Concluído'")
    pg.wait_for_selector(".occ img"); pg.wait_for_timeout(500)
    assert pg.locator(".occ").count()==2 and pg.locator(".occ img").count()==3
    assert "Juliana Conferente" in pg.locator(".drawer").inner_text()
    pg.screenshot(path=f"{OUT}/c3_detalhe_ocorrencias.png",full_page=True)
    # admin desktop
    d=b.new_context(viewport={"width":1600,"height":1000}); pp=d.new_page(); pp.on("pageerror",lambda e: errors.append(str(e)))
    pp.goto(BASE+"/painel"); pp.fill("[name=username]","admin"); pp.fill("[name=password]","admin12345"); pp.click("#lf button"); pp.wait_for_selector("table.grid")
    pp.click("nav button[data-tab=notificacoes]"); pp.wait_for_selector("#addr")
    for n,e,cancel in [("Gerente do CD","gerente@cd-exemplo.com.br",True),("Compras","compras@cd-exemplo.com.br",False)]:
        pp.fill("#newr [name=name]",n); pp.fill("#newr [name=email]",e)
        if not cancel: pp.uncheck("#newr [name=on_cancel]")
        pp.click("#addr"); pp.wait_for_timeout(700)
    assert pp.locator("tr[data-id]").count()==2
    pp.screenshot(path=f"{OUT}/n1_notificacoes.png",full_page=True)
    pp.click("nav button[data-tab=desempenho]"); pp.wait_for_selector(".hbars"); pp.wait_for_timeout(800)
    pp.screenshot(path=f"{OUT}/d1_desempenho.png",full_page=True)
    pp.locator(".hb").first.hover(); pp.wait_for_timeout(200)
    assert pp.locator("#tip").is_visible()
    pp.click("nav button[data-tab=config]"); pp.wait_for_selector("[name=occurrence_types]")
    b.close()
print("ERROS JS:",errors or "nenhum"); print("OK",proto)
