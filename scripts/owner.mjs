import {randomBytes,scryptSync} from 'node:crypto';
// Run in the operator's own terminal. Never log these credentials to the application.
const role=process.argv[2] || 'owner';
const prefix={owner:'ADMIN',support:'SUPPORT',publisher:'PUBLISHER'}[role];
if(!prefix) throw Error('Укажите owner, support или publisher.');
const password=randomBytes(20).toString('base64url');
const salt=randomBytes(16).toString('hex');
console.log('Сохраните пароль учётной записи в менеджере паролей:',password);
console.log('В .env поместите эти две строки:\n'+prefix+'_LOGIN='+role+'\n'+prefix+'_PASSWORD_HASH='+salt+':'+scryptSync(password,salt,64).toString('hex'));

