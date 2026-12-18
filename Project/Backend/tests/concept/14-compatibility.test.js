const { fall, start, assert, PASSWORT } = require('./helpers/environment');
const H = start('kompatibilitaet');
const { F, req, erwarte, unveraendert, db } = H;
const days = () => req('GET', `/api/courses/${F.C1}/days`);
const createDay = (fields) => req('POST', `/api/courses/${F.C1}/days`, {date:null,startTime:'08:15',endTime:'11:45',...fields});
fall('COMP-001', 'P1', 'I', 'Logische Tage ohne Kalenderdatum', v => {
  v('explizites null wird unveraendert gespeichert', async () => {
    const day = erwarte(await createDay(), 201);
    assert.equal(day.date, null);
    assert.equal((await db('SELECT date FROM Course_day WHERE id = ?', [day.id]))[0].date, null);
    const plan = erwarte(await req('GET', `/api/feinplanung?dayId=${day.id}`), 200);
    assert.equal(plan.day.date, null);
  });
  v('Zeitaenderung erhaelt null; Datum kann gesetzt und geloescht werden', async () => {
    const day = erwarte(await createDay(), 201);
    const path = `/api/courses/${F.C1}/days/${day.id}`;
    assert.equal(erwarte(await req('PUT',path,{startTime:'09:00'}),200).date,null);
    assert.equal(erwarte(await req('PUT',path,{date:'2027-01-04'}),200).date, Date.parse('2027-01-04T00:00:00Z')/1000);
    assert.equal(erwarte(await req('PUT',path,{date:null}),200).date,null);
  });
  v('Teilweise Datierung verschiebt logische Tagesindizes nicht', async () => {
    await db('DELETE FROM Course_day WHERE fk_course_id = ?', [F.C1]);
    const a=erwarte(await createDay(),201), b=erwarte(await createDay(),201), c=erwarte(await createDay(),201);
    await db('UPDATE OutlinePlanning SET day_index=0 WHERE id=?',[F.O1]);
    erwarte(await req('PUT',`/api/courses/${F.C1}/days/${a.id}`,{date:'2027-01-04'}),200);
    assert.deepEqual(erwarte(await days(),200).map(d=>d.id),[a.id,b.id,c.id]);
    const placements=erwarte(await req('GET',`/api/grobplanung/course/${F.C1}/placements`),200);
    assert.equal(placements.find(p=>p.outlineId===F.O1).dayId,a.id);
  });
});
fall('COMP-002', 'P1', 'S', 'Benutzeranlage im geschuetzten Admin-Bereich', v => {
  const input={email:'newadmin@example.com',password:PASSWORT,role:'admin',firstName:'Neu',lastName:'Admin'};
  v('ohne Anmeldung gesperrt',()=>unveraendert(async()=>{erwarte(await req('POST','/api/admin/users',input,null),401);}));
  v('normale Benutzer gesperrt',()=>unveraendert(async()=>{erwarte(await req('POST','/api/admin/users',input,'U1'),403);}));
  v('Admin kann ein Admin-Konto erstellen und dieses kann sich anmelden',async()=>{
    const created=erwarte(await req('POST','/api/admin/users',input),201);
    const user=erwarte(await req('GET',`/api/admin/users/${created.id}`),200);
    assert.equal(user.role,'admin');
    const login=erwarte(await req('POST','/api/auth/login',{email:input.email,password:input.password},null),200);
    assert.equal(login.user.role,'admin');
    assert.equal(login.user.password_hash,undefined);
  });
  v('Duplikat 409; unbekannte Rolle und ungueltige Profile 400',async()=>{
    erwarte(await req('POST','/api/admin/users',input),201);
    await unveraendert(async()=>{erwarte(await req('POST','/api/admin/users',input),409);});
    for (const fields of [{email:'x@example.com',role:'superadmin'},{email:'x@example.com',firstName:[]},{email:'x@example.com',password:'kurz'}]) {
      await unveraendert(async()=>{erwarte(await req('POST','/api/admin/users',{...input,...fields}),400);});
    }
  });
  v('Oeffentliche Registrierung bleibt fuer Admin-Rolle gesperrt',()=>unveraendert(async()=>{erwarte(await req('POST','/api/auth/register',input),400,'INVALID_ROLE');}));
});
