-- 119 — Awards nominee data polish (applied live 2026-12-16).
-- * TMDB photos/posters for 149 nominees that had no image.
-- * Fan-facing subtitles: internal research notes ("pending", "2nd slot"…) removed.
-- * "(K)"/"(C)" name suffixes removed (the world badge shows it) and resulting duplicates archived.

update award_nominees n set image_path = 'https://image.tmdb.org/t/p/w500/' || v.p
from (values
  ('f47b366b-a2b5-4618-8c53-760a7763da59','sNOi9OsmoYgBk44N0R1mq51BHsQ.jpg'),
  ('b6b36155-0ea2-4301-bfc9-ed3322a3115a','9CWqaJKh4IlJZ60SwqkOMXNAroL.jpg'),
  ('577f0f97-e035-4537-b31b-4c2090e61b87','bj8YIJd7kXnIoemM0GDqelon3kX.jpg'),
  ('b444e0eb-f26a-48c7-be29-d3243caa603f','aLJgImwImy1lfOCZTOBkh4T0xt5.jpg'),
  ('bf3a4771-26aa-4492-ae7d-b6d6f36ed169','6RBiKyGLczeCrgnu1tfw5URRvEg.jpg'),
  ('471e06e2-a64e-46b7-ac46-3787d14e44e0','zJG3K9Ey4EJp9p2wu88UchkgRG0.jpg'),
  ('eef202da-de05-482c-9a8a-90d373b78289','iACGQCFJZUMsy4ywEzNiPokXFB9.jpg'),
  ('9c8e7f65-8537-4c23-8475-d52cee31b468','vsXA4vbmlYDUmAAUuLBYQUUcMcF.jpg'),
  ('ac5a314b-fafd-4d24-a8f7-184ad1bfece8','alng9fwgzTN1roULyQPKEtKSmk3.jpg'),
  ('5f59f6cc-faa1-4c86-b352-3cfd2bf6d6e5','pnSbq1pNDb0uLkzGOJ8zy7piBvb.jpg'),
  ('0f184d2d-0d13-4e98-9a00-6c6d0c7b51ec','cB95no6uPnMu5FdlVWK3cO9k5xR.jpg'),
  ('b11ab527-0b26-4707-b9c3-bc5ec029eb95','468n73j2sSJIbfZvsIZvDpvUaS8.jpg'),
  ('bfd451ef-1e87-4618-b4fd-62bc8ddcf2e2','s9RWmg01tHjripYkeIicV78vo6x.jpg'),
  ('fd6b5ddc-77a9-4111-b55c-0ca9f4fe82f0','anylalvMOzuctoNu2Wn36ZoyW6G.jpg'),
  ('8f67bbf4-d3b1-4c08-9c11-06997a62e1b3','uNhKOO9lIAFXF11LM6gjCrX2CJz.jpg'),
  ('e6918f86-6e2c-45c1-b128-964350d3d954','8k0wgguw0sYfZjG6hw7ntQnYrOn.jpg'),
  ('3eb7e456-4136-41e9-92a8-c754188ffaf7','9MoDiFTclTYZcTRWjgAXzI1UL0z.jpg'),
  ('68e250d1-7776-4c5e-b674-9ad2bea03be2','zn5f0GMBFHFo9DepX6ieokszRsv.jpg'),
  ('409a54a2-8304-487b-92ac-44625bfd7aae','enVYwzEdTd7fKSZSX7DzyFUoacP.jpg'),
  ('4971951f-16f0-4a9f-b8e5-670a4b96b4dd','3W570R5S7hcjKb1gLLRMVc7liJH.jpg'),
  ('59ab526f-4a05-4586-8b6b-ffa64ec9f809','5wyerOQUW0Ej7Xs8eqfwdoJgV7E.jpg'),
  ('cca278eb-9388-475a-bb15-7eb15546b0a3','kaVjQKPCrhTBlPGlyvbkCfq2TP5.jpg'),
  ('397a6bb6-a1ea-4782-9ed2-92a6e9932d1b','2PqeVq0KV1pEUgeeSquk2ljfMR0.jpg'),
  ('82eba407-a451-403d-809e-93aafece961d','rix91XOQ3xiNSLoWHXFnuklRxgi.jpg'),
  ('c56e7b7f-2af4-4ee1-b36a-c52d41c91d71','yMewBOV3obNFI7UuCkb8pJXjiWW.jpg'),
  ('07841179-3477-4029-9832-c4d6ae335777','uNhKOO9lIAFXF11LM6gjCrX2CJz.jpg'),
  ('f92a25aa-945e-49bb-8759-ceb87a21ff6b','kZUO2s2ZsBRYZ8acu0wMzlGHpRS.jpg'),
  ('7538d5ac-8c19-4277-9178-12f14b71f3fe','alng9fwgzTN1roULyQPKEtKSmk3.jpg'),
  ('7314e08c-b3c6-4959-93fe-d531dd6dbb11','5wyerOQUW0Ej7Xs8eqfwdoJgV7E.jpg'),
  ('51b7ea94-fe60-4642-9d91-9d42c417ad88','bcZLy3t0EXvRY4EWsD5BoEt3xOM.jpg'),
  ('28cdc96c-04b8-44e9-8f28-f7e0c3a88dff','t0psHFEQrvtJthdd2Y9M7HyHPey.jpg'),
  ('9806d574-86e8-4481-afe0-11603a374ab7','wdevvu2YLIvAPVEkScjO9JGbioq.jpg'),
  ('63c1ff93-66a3-49ba-9ba0-6834c876fa54','uUiItarv4zzCdanv5Rpt9WSlscR.jpg'),
  ('4b5a7388-dac0-432e-ad72-37273f47c917','wf4EN9a9LjKydlwBVjhJ6Z1vj72.jpg'),
  ('8b4be950-0b13-4820-8e83-730a316ddad3','z7oPJy5Q1jsBJMygBdwWJS3b3n9.jpg'),
  ('01eb213d-7a37-4f27-a4f4-ae10e4bc573a','75yEUkCh7TG21JIzatSpPv2v98T.jpg'),
  ('ff5e4298-588d-41d2-8a78-cfe42f88bda9','vseMgotMJtDfPTqXi7QKAq4B0zP.jpg'),
  ('8c7081a6-b505-4501-bbfb-5a1887bd4374','71ey2m4Ono5wHYAl4cUjJvYwrzP.jpg'),
  ('2db1270a-04a0-4d2e-9893-0b8ab13f8bb3','6YXUrwYvERom50wNGHh09YMGo4T.jpg'),
  ('2f2fcc75-3ba9-41ee-ba98-8770926c13e2','8aj45J8AoEnidX08NlgY9l4foE8.jpg'),
  ('ae9e7789-5bc7-4cef-b357-ead3e7f59005','3tJyYJ71YJPYTaRQpg68ezLryhW.jpg'),
  ('2ca651bc-b9c4-428b-9aea-6c5dfc4f28e0','855aD0tnj8rOJRdVfeu26eXdFO3.jpg'),
  ('27ea9667-1adb-49d2-b865-7f80857f1ea8','aGioImJo594gFj5XjbuOKgKnLun.jpg'),
  ('5c616548-c78a-47df-a6d2-9da9688b34ce','udpCZrF7LCI434PxureBrdZeOf7.jpg'),
  ('71ac178c-1597-47d2-8dd9-00c136a3d768','y9216qAseV8tR6PWQVYA9zL2dAP.jpg'),
  ('0fe43bc7-254d-4f3e-ac60-798f5e072f1b','opTeHaQv6cNVlM33Tk50C2uxjeI.jpg'),
  ('5cd24c45-f76d-4c8d-a4a2-ce1d1d587821','nd7F98xzR3dFaUnzD8hc03374eR.jpg'),
  ('a148b64a-9760-40cb-8258-15e3cc306008','sc27bY7VuG90lH0IqMn0BmHPgjO.jpg'),
  ('3919a0cf-9e57-42d8-aa09-186a4731311f','fJ9WuBWSp7DPVwpHmzfhL14yvuI.jpg'),
  ('16f9e4b9-f1ae-42c8-8fe5-a85c42e0f5ab','9oguaOrJeDTqZLSmtIiGa5Lez28.jpg'),
  ('d9eaf2ce-7a80-4da1-a123-dbd5d478775e','4WUU4DcndOc9c9odHHNCrve6AdE.jpg'),
  ('ec1b4a91-69c6-4b05-a3bc-501317b7c705','dt5bmKeG7qbvDwHrxFZFxiGc9fZ.jpg'),
  ('2c12cec6-2456-4e9c-9044-3765eca5f6e4','n5qPFPhxbXoR4LLt16IdV9STZ0n.jpg'),
  ('362dbbcf-7b23-43b4-b22e-6410f393ec2e','b66oPHkDcqdVaXgYR8yf291sfjU.jpg'),
  ('4b3cea52-a09f-4ac3-8ea6-101b9ed078a2','sIGBlUCXt8pBqZhjesm4PKthEIn.jpg'),
  ('fdef24e2-abfd-437a-b251-b3346cf075f4','laCfweiT6RDh8mf439OrGh9blD1.jpg'),
  ('4736d3b7-3cb5-4a6c-a51a-e27970bb55e6','jmPIPMGF6E0YeCZMS0EMIVfc8UH.jpg'),
  ('4db38b9f-e868-4e05-9178-12029a212ea6','wt0uE34RJCsELecJy27VlkqqZlb.jpg'),
  ('34982a21-3a39-4c4d-b0a5-e053738bc2d2','6wOMYEHEBKGZ6lrCwqmP3aE2Gr7.jpg'),
  ('118c02a4-7f70-4033-8b21-9b83d1ce79e1','70LMBI5p6G3T1jrTz3F2gIekgAG.jpg'),
  ('26d6abab-50ce-4cb0-b20c-3146b75f9518','mxa7YxVln3Rwnd2Va82PoclTznj.jpg'),
  ('ac984613-8a06-44a8-8ea9-d25754e3b1cc','g2CSCJuWm7IcpuRjxySQvZcJYnp.jpg'),
  ('44a51cd3-211b-46de-b44a-ad7b7a21b545','xWYVlBIWrpdiGnSRfLgZIxf2V11.jpg'),
  ('88883ecd-b761-4b68-a16d-1851c0005eb1','9bB4tJbjViEsQCMJ0qth7wuzpNA.jpg'),
  ('3782cd3b-048a-4cf2-a277-75528875caca','b1g5Swp1QsRwrx0AoHUkZvdam1m.jpg'),
  ('05f43063-1d1d-447b-8392-1b795e737f67','nDDVzQfv95PGwj9nV2fJvUrkcvU.jpg'),
  ('0ce4a34c-2ae8-48cf-8c35-ba34a6d738c6','kPHv37XVpyWCsae3gtHujw1wPyW.jpg'),
  ('875f116a-7732-403d-a330-6f2cec81c9ee','kPHv37XVpyWCsae3gtHujw1wPyW.jpg'),
  ('38a33e3b-5e29-47de-a5b0-70c874da0066','bZr3i8yczHGDzyqZQ9oOArEEVON.jpg'),
  ('b06a9bf5-4e1f-4746-a61b-81643b40ec24','fMECSPrTmRClSViMsXFYmiYIcWP.jpg'),
  ('0c5e77a4-c28b-4489-a4c0-8ff81188affb','nDDVzQfv95PGwj9nV2fJvUrkcvU.jpg'),
  ('b4773d70-49f9-4550-afb6-a33fae67757a','g2CSCJuWm7IcpuRjxySQvZcJYnp.jpg'),
  ('bb96740a-7e9d-4fe4-9976-a4bca68fe283','g2CSCJuWm7IcpuRjxySQvZcJYnp.jpg'),
  ('8118c2a6-da41-435d-ad85-495b499b0aa4','mxa7YxVln3Rwnd2Va82PoclTznj.jpg'),
  ('933fbb50-b7f8-4089-8d82-a0cb4a19e0c1','ocXkHSslrSWMz2ZJGl5MjF6dQr3.jpg'),
  ('a6d0cdbb-b9ff-4f10-b1d8-3e1ed8fb65b5','euBlF64efQmsl2y54LeNmLQPNob.jpg'),
  ('a66a054f-1bee-4392-904e-adf6149455a6','euBlF64efQmsl2y54LeNmLQPNob.jpg'),
  ('9eb8d5e3-8aec-4b8a-9319-2210d11b521d','ocXkHSslrSWMz2ZJGl5MjF6dQr3.jpg'),
  ('f2fdc68b-5dde-463c-8a94-ba04bd06da1e','rYLQbyIvbEd0lF84iXrx7CbPcBB.jpg'),
  ('1e8a45ee-d334-4a46-99ae-8c0d25f6b9ce','lGFngmJWMO4HTPcI0sUGKBAFqMe.jpg'),
  ('b27c7673-dba6-4c73-964f-d760655f0eb9','lGFngmJWMO4HTPcI0sUGKBAFqMe.jpg'),
  ('98f0e7b2-60b9-47aa-97fe-042757c451d3','gLdq14pvUSaCOcoDpaAHJdx7usB.jpg'),
  ('b3fc758f-1b93-49d5-b0b9-e9379a6f3f8f','bZr3i8yczHGDzyqZQ9oOArEEVON.jpg'),
  ('8100ebe9-dbe7-4edd-91a7-9418fa278a54','oHJEOqCThfhyLthWV9NldZketwU.jpg'),
  ('8a050ec3-66e7-434c-a031-77a18d4176e2','jNSdNnAckYYsz28Fh5MObFejMGa.jpg'),
  ('a97c3d27-1159-47be-b287-cb5c270a232c','i25Ql6St049JqWFLVBQx1LjItx4.jpg'),
  ('6fd150b0-3bce-4b8e-94e9-0e25a1df3a80','jIK5wFy7u2Yg6PZiZWpQ7rlj3BM.jpg'),
  ('cfb9b19f-0bf5-4195-a6fb-ca7a0c6a1915','sRhMX7o6PJDf4XcO8jJ1qMXEZOP.jpg'),
  ('760ecbd2-0d61-4770-ab33-89076d88c991','lHOwUo95pmT79CCUqHre3Q0Xxr9.jpg'),
  ('166c7057-d877-4dc7-8b6e-d539c82acd2a','A26tjHviL0JyuGiuhwP3GFogsep.jpg'),
  ('6ce78b77-53a8-4f93-a580-1fb4af7ddfc3','jpjXRqv0NkYvaSdYHlAsksOsxDL.jpg'),
  ('ca5fa44b-72d5-4a2e-83df-57cf2fe20c52','9pVwAvlGvktmfT7wwFSa1a9a9nO.jpg'),
  ('86dad801-3943-4a6b-a7b1-2ae965607c31','rYLQbyIvbEd0lF84iXrx7CbPcBB.jpg'),
  ('23aba001-acb5-442e-96b9-583ff37aa223','g2CSCJuWm7IcpuRjxySQvZcJYnp.jpg'),
  ('8015817b-7f6e-4ed3-9cdb-aa52d7c48ce9','eXxUEedwMQVQ2XimUK1MyBtDyla.jpg'),
  ('5180fc0a-fcc5-4fe3-ae26-19d49787aae9','rYLQbyIvbEd0lF84iXrx7CbPcBB.jpg'),
  ('44056688-04f0-4bfd-81fb-10e1eeb2a6e3','rYLQbyIvbEd0lF84iXrx7CbPcBB.jpg'),
  ('8e5e42ec-1f38-469c-b6bf-f6e2abecf94a','g2CSCJuWm7IcpuRjxySQvZcJYnp.jpg'),
  ('2db77abe-9b7b-4798-9f04-8889bf4fa9ea','ocXkHSslrSWMz2ZJGl5MjF6dQr3.jpg'),
  ('ab4e92b0-aeda-4bc0-84c3-7ea54ff7e687','fMECSPrTmRClSViMsXFYmiYIcWP.jpg'),
  ('436f7ae1-40f6-4048-8702-7542a42a98be','6zbLpK1wRWySvpNx0KimiH1KNN6.jpg'),
  ('a71227d3-0df5-485a-afd0-48b71e9847c8','ljyKulZlPe25HPBzdixdNvVoaG7.jpg'),
  ('a136e6b6-e87f-44f5-a9d2-529d88467033','uOFfEaWRxrlWcefcmZP1tBv15Mh.jpg'),
  ('5a0377f5-d68d-4985-8726-c913370a4389','yBZMu2fUYNvLR1OX12JCUJqPoxw.jpg'),
  ('7716db86-05a2-4b30-ae29-7d7c0cbc45d8','etjHXvHDpfFqCwZCfGhhg8L9oUY.jpg'),
  ('80f8895a-17cc-4522-baa0-96407220c5aa','5ry36AmN53kZzDiyQflvS8iLNYf.jpg'),
  ('95b9430c-af9c-4e99-9c6d-50ac63b7e395','iyhP97U7gFwLcYwdW52mwj3Y4UR.jpg'),
  ('99bd4a5f-8bbb-4379-8eb9-cfcf442ab83b','asuUwah7AtgbCCpnhkeIvGUfgrF.jpg'),
  ('27d5cac9-9b13-4966-87ae-ad2b918e297a','1BK1MrjPqgXVWa6iwpKnbY89qpk.jpg'),
  ('6d965809-2a43-4d19-bbfa-bc6f0fd23c50','58NDpeNIEAygjZeYj3zc8he2Zsr.jpg'),
  ('e9dc80b0-c67e-4572-a52c-6280e42310ed','hpgMcqgkjadsmVpfIMQlXEBCnpL.jpg'),
  ('e244d437-b668-4a24-8e70-aceb1664569b','4QSPbSOSh24BoVUT5WVO8MUUEP8.jpg'),
  ('e8c10fda-7443-4e73-892a-b33b29863cec','ybt56LNTOD33mznwHMOYkEBuH0I.jpg'),
  ('2232e8eb-2fb2-4f30-a966-71f2d030f80a','eEew7exX9PSgGgreNIOPyYRMtKD.jpg'),
  ('b1bb100c-ab91-4671-8b15-925315c9422c','RkMtH92v7nyHZEDTb6adogslev.jpg'),
  ('f89da4e2-70c5-40d0-8a6b-afb6bf59bdbe','31VmOwvV7qmXpLU3A9SyAEmhw1r.jpg'),
  ('2c66b332-43bc-4ac1-8795-bc5423fb773b','8T371pN03ScemELE53Fr4f8t5KN.jpg'),
  ('c023ed40-b547-4cd2-a4c9-aba39634ff91','ygnrFg8oXpFFVDnb2u0xkWfxjbC.jpg'),
  ('29575b99-51bf-40ba-bd15-f5aaffe1e459','bZr3i8yczHGDzyqZQ9oOArEEVON.jpg'),
  ('1f7adb54-1390-43dc-956b-f88eb7694033','2CfTNVaR8kZQkWtWWE3Cntaiq33.jpg'),
  ('c616117a-2578-40b5-b0e8-c0c5884ab570','gKaa3F5dvrkRTq0h94SipCLGK5m.jpg'),
  ('ff5ca41c-f2cd-4673-9acd-9e6a62f8071e','gLdq14pvUSaCOcoDpaAHJdx7usB.jpg'),
  ('bfc2c607-01be-47ab-8ec1-6c49393287d8','32xB4tvOEixN0XUuL43I8qy9ghg.jpg'),
  ('c40de14e-5e6a-4729-952f-ef3c6f541a4d','bZr3i8yczHGDzyqZQ9oOArEEVON.jpg'),
  ('ac767cf6-8925-4126-8c84-db2cae96c07f','kPHv37XVpyWCsae3gtHujw1wPyW.jpg'),
  ('144e282c-f3ec-4767-a6a0-b918aab5f952','ygnrFg8oXpFFVDnb2u0xkWfxjbC.jpg'),
  ('e83de2b2-e5cd-454c-a1ea-292c5b2bfa01','2CfTNVaR8kZQkWtWWE3Cntaiq33.jpg'),
  ('0d861167-7e5b-439c-833d-0704534c31a1','ocXkHSslrSWMz2ZJGl5MjF6dQr3.jpg'),
  ('13459a83-5413-4c16-87cd-7d0deff3d084','g2CSCJuWm7IcpuRjxySQvZcJYnp.jpg'),
  ('22af8d69-b8a8-4ec6-bf0a-13c8337bbd97','rYLQbyIvbEd0lF84iXrx7CbPcBB.jpg'),
  ('e83d9355-f02a-4d3c-905b-4a32d151497c','euBlF64efQmsl2y54LeNmLQPNob.jpg'),
  ('a0ee0b23-9342-4b79-bc9e-ed59c8754a5f','iaFykXvbKC24mbXWdhOZZk9rnO0.jpg'),
  ('1eb4faff-af8f-494e-8119-2dce984e0885','lGFngmJWMO4HTPcI0sUGKBAFqMe.jpg'),
  ('585d8ef6-266f-4d25-ba01-0eabb86a707e','bZr3i8yczHGDzyqZQ9oOArEEVON.jpg'),
  ('4beaae77-94d2-4003-9bf0-717c9c3d2976','ygnrFg8oXpFFVDnb2u0xkWfxjbC.jpg'),
  ('0e0ab3ba-005a-4342-9ff2-394334094615','6CgxIE21h2EofyrbTja1Jscgx35.jpg'),
  ('de0a0bd4-7bea-4735-8359-fe7152636ea0','b1g5Swp1QsRwrx0AoHUkZvdam1m.jpg'),
  ('320a5d1b-3a89-4923-a130-034eff03b1e9','32xB4tvOEixN0XUuL43I8qy9ghg.jpg'),
  ('76c02a5b-86fa-491f-b05e-22d142cb88ac','mxa7YxVln3Rwnd2Va82PoclTznj.jpg'),
  ('20fa5950-29d4-4b07-aedd-a2bd125ac204','eXxUEedwMQVQ2XimUK1MyBtDyla.jpg'),
  ('b200d330-2935-4c2e-b790-339bbb650f64','fMECSPrTmRClSViMsXFYmiYIcWP.jpg'),
  ('d7f9d49e-5945-4f3e-b03d-eae562d9c471','g2CSCJuWm7IcpuRjxySQvZcJYnp.jpg'),
  ('9c31fee7-ba09-4bd1-b203-16dede56a1e0','jj7AYkz2OLRDL1wfJmjTXyWQ5I4.jpg'),
  ('f044d4f4-f2ed-4c5b-b2c6-0c8ac98494e2','3jlaQYWWZgmLQMIsQ7uZid99Mlo.jpg'),
  ('bf9d3631-a402-4ea8-8b29-b971468235a4','2CfTNVaR8kZQkWtWWE3Cntaiq33.jpg'),
  ('7757b998-b3ea-4b6a-bd6b-396d2046f869','uRWqHI4R4nOSPpRnbr8JjnpCmgx.jpg'),
  ('368bf60b-a329-443b-b5e8-446a21ff59da','xWYVlBIWrpdiGnSRfLgZIxf2V11.jpg'),
  ('07c2d03b-c9fd-4873-a57d-b8c672d41047','afLKnB1yzh28YbpbB5Z5xragMf.jpg'),
  ('a4c74668-1069-44b3-a1e8-7face4104d1c','gKaa3F5dvrkRTq0h94SipCLGK5m.jpg')
) v(id, p)
where n.id = v.id::uuid and n.image_path is null;

with active as (
  select n.id from award_nominees n join award_categories c on c.id = n.category_id where c.status <> 'archived'
)
update award_nominees n set subtitle = nullif(trim(replace(
  regexp_replace(regexp_replace(n.subtitle, '\s*\([^)]*(slot|only|pending)[^)]*\)', '', 'gi'),
    ';\s*[^;]*(pending|slot|verified|framing|partially)[^;]*', '', 'gi'), ';', ' · ')), '')
from active a where a.id = n.id and n.subtitle is not null and n.subtitle ~ ';|\(';

update award_nominees n set display_name = regexp_replace(n.display_name, '\s*\((K|C)\)$', '')
from award_categories c where c.id = n.category_id and c.status <> 'archived' and n.display_name ~ '\((K|C)\)$';

update award_nominees n set archived = true
where n.id in (
  select id from (
    select n2.id, row_number() over (partition by n2.category_id, lower(n2.display_name) order by n2.sort) rn
    from award_nominees n2 join award_categories c on c.id = n2.category_id
    where c.status <> 'archived' and not n2.archived
  ) d where d.rn > 1
) and not exists (select 1 from award_votes v where v.nominee_id = n.id);

-- Correct the world badge for nominees merged from the old "Global" finalist lists, and replace
-- research notes left in the Fans' Choice subtitles with fan-facing credits.
update award_nominees set world = 'C' where id = '8ca348d2-c133-48a8-a723-1d4b3decadc5'; -- The Early Spring
update award_nominees set world = 'K' where id = '087ad3d4-a788-4a70-a77e-a178fe693869'; -- Teach You a Lesson
update award_nominees n set world = 'K',
  subtitle = case n.display_name
    when 'IU' then 'Singer · Actress'
    when 'Kim Seon-ho' then 'Actor'
    when 'Park Shin-hye' then 'Actress'
    when 'Cha Eun-woo' then 'Actor · ASTRO'
    when 'Jisoo (BLACKPINK)' then 'BLACKPINK · Actress'
    else n.subtitle end
from award_categories c
where c.id = n.category_id and c.title = 'Fans'' Choice Grand Prize' and n.world = 'Global' and not n.archived;
