// Connect/authenticate and verify TLS configuration; never sends a message.
import 'dotenv/config';import nodemailer from'nodemailer';import{recoveryConfig}from'../mail/config.js';
let transport;try{const c=recoveryConfig();if(!c.enabled)throw new Error();transport=nodemailer.createTransport(c.transport);await transport.verify();console.log(JSON.stringify({verified:true,sendsEmail:false}));}catch{console.error(JSON.stringify({verified:false,sendsEmail:false,code:'smtp_configuration_or_connection_failed'}));process.exitCode=1;}finally{transport?.close();}
