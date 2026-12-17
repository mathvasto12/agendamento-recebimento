# Teste de navegador da atualização de discrepâncias. Requer servidor em :3300 com banco novo e "npm run demo".
from playwright.sync_api import sync_playwright
BASE="http://localhost:3300"; OUT="/tmp/ui6"; errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
    for name,vp,mob in [("desk",{"width":1500,"height":950},False),("cel",{"width":390,"height":844},True)]:
        c=b.new_context(viewport=vp,is_mobile=mob,has_touch=mob,device_scale_factor=2 if mob else 1); pg=c.new_page()
        pg.on("pageerror",lambda e: errs.append(name+": "+str(e)))
        pg.on("request", lambda r: print("PUTBODY", r.post_data[:400]) if r.method=="PUT" else None)
        pg.on("response", lambda r: print("RESP", r.request.method, r.url.split("3300")[1][:40], r.status, r.text()[:120] if r.status>=400 else "") if "/api/discrep" in r.url and r.request.method!="GET" else None)
        pg.goto(BASE+"/painel"); pg.fill("[name=username]","operador"); pg.fill("[name=password]","operador123"); pg.click("#lf button")
        pg.click("nav button[data-tab=discrepancias]"); pg.wait_for_selector("tr[data-did]")
        pg.screenshot(path=f"{OUT}/{name}_1_lista.png")
        pg.locator("tr[data-did]").nth(0 if name=="desk" else 1).click(); pg.wait_for_selector("#dst")
        # situação + responsável
        pg.select_option("[name=status]","Em tratativa"); pg.fill("[name=owner]","Compras - Lucas"); pg.fill("[name=note]","Encaminhado ao comprador.")
        pg.click("#dst"); pg.wait_for_function("document.querySelector('.modal .dh').innerText.includes('Compras - Lucas')")
        # atualização
        pg.fill("[name=u_text]","Fornecedor contatado por telefone; enviará NF complementar.")
        pg.click("#dup"); pg.wait_for_function("document.querySelector('.hist').innerText.includes('Fornecedor contatado')")
        # editar registro
        pg.click("#ded"); pg.wait_for_selector("[name=reason]")
        pg.locator(".overlay").last.locator(".ditem").first.locator("[name=qty_received]").fill(str(__import__("random").randint(100,999)))
        pg.click("#dok"); pg.wait_for_selector(".err-msg")
        pg.fill("[name=reason]","Recontagem do item"); pg.click("#dok")
        pg.wait_for_function("document.querySelector('.hist') && document.querySelector('.hist').innerText.includes('Recontagem do item')", timeout=10000)
        # tratada
        pg.select_option("[name=status]","Tratada"); pg.click("#dst"); pg.wait_for_selector("#dsm .alert-err")
        assert "tratada" in pg.inner_text("#dsm").lower()
        pg.fill("[name=note]","NF complementar recebida e lançada."); pg.click("#dst")
        pg.wait_for_function("document.querySelector('.modal .dh .badge').textContent==='Tratada'")
        pg.screenshot(path=f"{OUT}/{name}_2_detalhe.png", full_page=True)
        txt=pg.inner_text(".hist")
        for t in ["Registro editado","Atualização","Situação atualizada","Em tratativa","Recontagem do item"]: assert t in txt, t
        pg.keyboard.press("Escape"); pg.wait_for_timeout(500)
        assert "Tratada" in pg.locator("tr[data-did]").first.inner_text()
        c.close()
    b.close()
print("ERROS JS:", errs or "nenhum"); print("OK")
